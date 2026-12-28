"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { isPublisherIsbn } from "@/lib/catalog/isbn";

type Detector = { detect(video: HTMLVideoElement): Promise<{ rawValue: string }[]> };
type DetectorConstructor = {
  new (options: { formats: string[] }): Detector;
  getSupportedFormats(): Promise<string[]>;
};

async function nativeDetector() {
  const Native = (window as Window & { BarcodeDetector?: DetectorConstructor }).BarcodeDetector;
  try {
    if (Native && (await Native.getSupportedFormats()).includes("ean_13")) {
      return new Native({ formats: ["ean_13"] });
    }
  } catch {
    // Use the browser decoder when the native API is unavailable.
  }
  return null;
}

export function Scanner({ onScan, onClose }: { onScan: (isbn: string) => void; onClose: () => void }) {
  const preview = useRef<HTMLVideoElement>(null);
  const [message, setMessage] = useState("Starting the camera…");
  const accept = useEffectEvent(onScan);

  useEffect(() => {
    const video = preview.current;
    if (!video) return;
    let stopped = false;
    let media: MediaStream | undefined;
    let controls: { stop: () => void } | undefined;
    let frameTimer: ReturnType<typeof setTimeout> | undefined;
    let lastInvalid = "";
    function release() {
      if (stopped) return;
      stopped = true;
      clearTimeout(frameTimer);
      clearTimeout(helpTimer);
      controls?.stop();
      media?.getTracks().forEach((track) => track.stop());
      video!.srcObject = null;
    }

    function read(rawValue: string) {
      if (stopped) return;
      if (isPublisherIsbn(rawValue)) {
        release();
        accept(rawValue);
      } else if (rawValue !== lastInvalid) {
        lastInvalid = rawValue;
        setMessage("That barcode is not a book ISBN. Try the publisher barcode or enter the ISBN manually.");
      }
    }

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setMessage("The camera is unavailable here. Enter the ISBN manually.");
        return;
      }

      try {
        media = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
        });
        if (stopped) {
          media.getTracks().forEach((track) => track.stop());
          return;
        }

        setMessage("Hold the publisher barcode inside the frame.");
        const native = await nativeDetector();
        if (stopped) return;
        if (native) {
          video!.srcObject = media;
          await video!.play();
          async function frame() {
            if (stopped) return;
            try {
              const results = await native!.detect(video!);
              const book = results.find(({ rawValue }) => isPublisherIsbn(rawValue));
              if (book || results[0]) read((book ?? results[0]).rawValue);
            } catch {
              if (stopped) return;
              try {
                await fallback();
              } catch {
                if (!stopped) {
                  release();
                  setMessage("The barcode reader could not start. Enter the ISBN manually.");
                }
              }
              return;
            }
            if (!stopped) frameTimer = setTimeout(frame, 180);
          }
          await frame();
        } else {
          await fallback();
        }
      } catch (error) {
        if (stopped) return;
        release();
        setMessage(error instanceof DOMException && error.name === "NotAllowedError"
          ? "Camera permission was denied. Allow camera access and reopen the scanner, or enter the ISBN manually."
          : "The camera could not start. Enter the ISBN manually.");
      }
    }

    async function fallback() {
      const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([
        import("@zxing/browser"),
        import("@zxing/library"),
      ]);
      if (stopped || !media) return;
      const hints = new Map([[DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13]]]);
      const reader = new BrowserMultiFormatReader(hints, {
        delayBetweenScanAttempts: 200,
        delayBetweenScanSuccess: 400,
      });
      controls = await reader.decodeFromStream(media, video!, (result) => {
        if (result) read(result.getText());
      });
      if (stopped) controls.stop();
    }

    function pause() {
      if (!stopped) {
        release();
        setMessage("Camera stopped. Reopen the scanner to continue or enter the ISBN manually.");
      }
    }

    function visibility() {
      if (document.hidden) pause();
    }

    const helpTimer = setTimeout(() => {
      if (!stopped) setMessage("Try better light or move the barcode closer. You can also enter the ISBN manually.");
    }, 12_000);
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", pause);
    void start();
    return () => {
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", pause);
      release();
    };
  }, []);

  return (
    <section className="scanner" aria-label="Publisher barcode scanner">
      <div className="scanner-preview">
        <video ref={preview} playsInline muted aria-label="Camera preview" />
        <div className="scanner-frame" aria-hidden="true" />
      </div>
      <div className="scanner-controls">
        <p role="status">{message}</p>
        <button type="button" className="button button-secondary" onClick={onClose}>Close scanner</button>
      </div>
    </section>
  );
}
