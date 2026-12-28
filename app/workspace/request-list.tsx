import Link from "next/link";
import { listHolds } from "@/lib/circulation/holds";
import { listRenewals } from "@/lib/circulation/renewals";
import { currentCollegeDate } from "@/lib/circulation/date";
import { myRequestsPath, staffRequestsPath } from "@/lib/circulation/request-types";
import { RequestForm } from "./request-form";

const labels: Record<string, string> = {
  queued: "Queued", ready: "Ready for pickup", fulfilled: "Collected",
  canceled: "Canceled", expired: "Pickup expired", pending: "Pending",
  approved: "Approved", declined: "Declined",
};

export function RequestList({ params, userId }: {
  params: Record<string, string | string[] | undefined>; userId?: string;
}) {
  const staff = userId === undefined;
  const holds = params.view !== "renewals";
  const closed = staff && params.history === "1";
  const page = typeof params.page === "string" && /^[1-9]\d{0,3}$/.test(params.page) ? Number(params.page) : 1;
  const offset = (page - 1) * 25;
  const scope = userId === undefined ? { closed, offset } : { userId, offset };
  const today = currentCollegeDate();
  const holdRows = holds ? listHolds(today, scope) : [];
  const renewals = holds ? [] : listRenewals(scope);
  const length = holdRows.length + renewals.length;

  function url(showHolds: boolean, history = false, number = 1) {
    const search = new URLSearchParams();
    if (!showHolds) search.set("view", "renewals");
    if (history) search.set("history", "1");
    if (number > 1) search.set("page", String(number));
    return (staff ? staffRequestsPath : myRequestsPath) + (search.size ? "?" + search : "");
  }

  return (
    <>
      <nav className="circulation-modes" aria-label="Request type">
        <Link prefetch={false} href={url(true, closed)} aria-current={holds ? "page" : undefined}>Holds</Link>
        <Link prefetch={false} href={url(false, closed)} aria-current={holds ? undefined : "page"}>Renewals</Link>
      </nav>
      {staff && (
        <nav className="circulation-modes" aria-label="Request status">
          <Link prefetch={false} href={url(holds)} aria-current={!closed ? "page" : undefined}>Active</Link>
          <Link prefetch={false} href={url(holds, true)} aria-current={closed ? "page" : undefined}>History</Link>
        </nav>
      )}
      {length === 0 && <p className="card catalog-surface">{holds ? "No holds to display." : "No renewal requests to display."}</p>}
      {holdRows.slice(0, 25).map((hold) => {
        const active = hold.status === "queued" || hold.status === "ready";
        return (
          <article key={hold.id} className="card catalog-surface request-card">
            <div className="catalog-heading">
              <h2>{hold.title}</h2>
              <span className="availability" data-available={hold.status === "ready"}>{labels[hold.status]}</span>
            </div>
            {staff && <p>{hold.borrower}{hold.member_number ? " · " + hold.member_number : ""}</p>}
            {hold.status === "ready" && <p>Pick up by <time dateTime={hold.pickup_until ?? undefined}>{hold.pickup_until}</time>
              {" · "}{hold.accession} · Shelf {hold.shelf}</p>}
            {hold.close_reason && <p>{hold.close_reason}</p>}
            {active && (
              <div className="request-controls">
                {staff && hold.status === "queued" && Boolean(hold.first_in_queue) &&
                  <RequestForm action="ready" id={hold.id} label="Mark ready for pickup" primary />}
                {staff ? (
                  <details><summary>Cancel hold</summary><RequestForm action="close-hold" id={hold.id} label="Confirm cancellation" reason /></details>
                ) : <RequestForm action="cancel-hold" id={hold.id} label="Cancel hold" />}
              </div>
            )}
          </article>
        );
      })}
      {renewals.slice(0, 25).map((renewal) => (
        <article key={renewal.id} className="card catalog-surface request-card">
          <div className="catalog-heading">
            <h2>{renewal.title}</h2>
            <span className="availability" data-available={renewal.status === "approved"}>{labels[renewal.status]}</span>
          </div>
          <p>{renewal.accession}{staff ? " · " + renewal.borrower : ""}{staff && renewal.member_number ? " · " + renewal.member_number : ""}</p>
          <p>{renewal.new_due_on ? "Renewed through " : "Due date at request "}
            <time dateTime={renewal.new_due_on ?? renewal.previous_due_on}>{renewal.new_due_on ?? renewal.previous_due_on}</time>
          </p>
          {renewal.reason && <p>{renewal.reason}</p>}
          {renewal.status === "pending" && (
            <div className="request-controls">
              {staff ? (
                <>
                  <RequestForm action="approve" id={renewal.id} label="Approve renewal" primary />
                  <details><summary>Decline renewal</summary><RequestForm action="decline" id={renewal.id} label="Confirm decline" reason /></details>
                </>
              ) : <RequestForm action="cancel-renewal" id={renewal.id} label="Cancel renewal request" />}
            </div>
          )}
        </article>
      ))}
      {(page > 1 || length > 25) && (
        <nav className="catalog-pagination" aria-label="Request pages">
          {page > 1 && <Link prefetch={false} className="button button-secondary" href={url(holds, closed, page - 1)}>Previous</Link>}
          <span>Page {page}</span>
          {length > 25 && page < 9999 && <Link prefetch={false} className="button button-secondary" href={url(holds, closed, page + 1)}>Next</Link>}
        </nav>
      )}
    </>
  );
}
