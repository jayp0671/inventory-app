import { useEffect, useRef, useState } from "react";
import { BrowserMultiFormatReader } from "@zxing/browser";
import { BarcodeFormat, DecodeHintType } from "@zxing/library";
import { API_BASE } from "../config";
import axios from "axios";
axios.get(`${API_BASE}/items`);

/**
 * ProScanner
 * Props:
 *  - onResult(text, rawResult)
 *  - onError?(err)
 *  - initialDeviceId? (string)
 */
export default function ProScanner({ onResult, onError, initialDeviceId }) {
  const videoRef = useRef(null);
  const controlsRef = useRef(null);
  const trackRef = useRef(null);

  const [devices, setDevices] = useState([]);
  const [deviceId, setDeviceId] = useState(initialDeviceId || "");
  const [status, setStatus] = useState("idle"); // idle | scanning | paused
  const [torchAvailable, setTorchAvailable] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [lastError, setLastError] = useState("");

  // BROAD formats (retail + common alternates). Remove the map entirely to let auto-detect.
  const hints = new Map([
    [DecodeHintType.POSSIBLE_FORMATS, [
      BarcodeFormat.EAN_13,
      BarcodeFormat.EAN_8,
      BarcodeFormat.UPC_A,
      BarcodeFormat.UPC_E,
      BarcodeFormat.CODE_128,
      BarcodeFormat.CODE_39,
      BarcodeFormat.ITF,        // Interleaved 2 of 5 (cartons)
      BarcodeFormat.QR_CODE,    // sometimes products have QR
      BarcodeFormat.DATA_MATRIX, // small labels
      BarcodeFormat.PDF_417,    // some retail labels/IDs
    ]],
  ]);

  useEffect(() => {
    let cancelled = false;
    // timeBetweenScansMillis: throttle decodes so we don't spam callbacks
    const reader = new BrowserMultiFormatReader(hints, 200);

    (async () => {
      try {
        // Warm-up permission so labels populate
        try {
          const tmp = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
          tmp.getTracks().forEach((t) => t.stop());
        } catch {}

        const list = await BrowserMultiFormatReader.listVideoInputDevices();
        if (cancelled) return;
        setDevices(list);

        let chosen = deviceId;
        if (!chosen) {
          const env = list.find((d) => /back|rear|environment/i.test(d.label));
          chosen = env?.deviceId || list?.[0]?.deviceId || "";
          setDeviceId(chosen);
        }

        if (!chosen) {
          setLastError("No camera found");
          return;
        }

        await start(reader, chosen);
      } catch (e) {
        const msg = e?.message || String(e);
        setLastError(msg);
        onError?.(e);
      }
    })();

    async function start(readerInst, devId) {
      setStatus("scanning");

      // IMPORTANT: let ZXing manage the stream via decodeFromVideoDevice.
      // We only inspect the track after ZXing attaches it, to detect torch support.
      controlsRef.current = await readerInst.decodeFromVideoDevice(
        devId,
        videoRef.current,
        (result /* , err, ctrl */) => {
          if (result) onResult?.(result.getText(), result);
        }
      );

      // After stream is attached, try to get torch capability
      const stream = videoRef.current?.srcObject;
      const [track] = stream ? stream.getVideoTracks() : [];
      trackRef.current = track || null;

      try {
        const caps = track?.getCapabilities?.() || {};
        setTorchAvailable(!!caps.torch);
      } catch {
        setTorchAvailable(false);
      }
    }

    return () => {
      cancelled = true;
      if (controlsRef.current) {
        try { controlsRef.current.stop(); } catch {}
        controlsRef.current = null;
      }
      const stream = videoRef.current?.srcObject;
      if (stream) {
        try { stream.getTracks().forEach((t) => t.stop()); } catch {}
      }
      trackRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deviceId]);

  async function toggleTorch() {
    if (!trackRef.current) return;
    try {
      await trackRef.current.applyConstraints({ advanced: [{ torch: !torchOn }] });
      setTorchOn((v) => !v);
    } catch {
      setLastError("Torch not supported on this device/browser.");
    }
  }

  function pause() {
    if (controlsRef.current) {
      try { controlsRef.current.stop(); } catch {}
      controlsRef.current = null;
    }
    setStatus("paused");
  }

  async function resume() {
    // Re-trigger by simply switching state, effect will restart decode
    setStatus("idle");
    setDeviceId((d) => (d ? d + "" : ""));
  }

  return (
    <div className="grid" style={{ gap: 8 }}>
      <div className="video-wrap">
        <video
          ref={videoRef}
          className="video-el"
          muted
          playsInline
          autoPlay
          style={{ transform: "scaleX(-1)" }}
        />
      </div>

      <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
        <div className="row" style={{ gap: 8 }}>
          <label className="muted" style={{ fontSize: 12 }}>Camera</label>
          <select
            className="input"
            style={{ maxWidth: 280 }}
            value={deviceId}
            onChange={(e) => setDeviceId(e.target.value)}
          >
            {devices.map((d) => (
              <option key={d.deviceId} value={d.deviceId}>
                {d.label || d.deviceId.slice(0, 8)}
              </option>
            ))}
          </select>
        </div>

        <div className="row" style={{ gap: 8 }}>
          <button className="btn btn-ghost" onClick={status === "scanning" ? pause : resume}>
            {status === "scanning" ? "Pause" : "Resume"}
          </button>
          <button className="btn" disabled={!torchAvailable} onClick={toggleTorch}>
            {torchOn ? "Torch Off" : "Torch On"}
          </button>
        </div>
      </div>

      {lastError && <div style={{ color: "#a33" }}>{lastError}</div>}
    </div>
  );
}
