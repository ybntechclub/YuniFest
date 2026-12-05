import React, { useEffect, useRef, useState } from 'react';
import { BrowserQRCodeReader, IScannerControls } from '@zxing/browser';
import {
  Camera, CameraOff, Flashlight, RefreshCw, ImageUp, AlertTriangle, Loader2, Play, Pause
} from 'lucide-react';

interface QrScannerViewportProps {
  onScanCode: (rawCode: string) => void;
  isBusy?: boolean;
  onScanErrorToast?: (msg: string) => void;
}

export const QrScannerViewport: React.FC<QrScannerViewportProps> = ({
  onScanCode,
  isBusy = false,
  onScanErrorToast,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const activeTrackRef = useRef<MediaStreamTrack | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastScanRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });
  const onScanCodeRef = useRef(onScanCode);
  const isBusyRef = useRef(isBusy);

  onScanCodeRef.current = onScanCode;
  isBusyRef.current = isBusy;

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [isScanning, setIsScanning] = useState(true);
  const [isInitializing, setIsInitializing] = useState(true);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const torchOnRef = useRef(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [retryCounter, setRetryCounter] = useState(0);

  const stopCameraResources = () => {
    try {
      if (activeTrackRef.current && torchOnRef.current) {
        activeTrackRef.current.applyConstraints({
          advanced: [{ torch: false } as MediaTrackConstraintSet],
        }).catch(() => {});
      }
    } catch {
      // ignore
    }

    try {
      controlsRef.current?.stop();
    } catch {
      // ignore
    }
    controlsRef.current = null;

    if (activeTrackRef.current) {
      try {
        activeTrackRef.current.stop();
      } catch {
        // ignore
      }
      activeTrackRef.current = null;
    }

    const vid = videoRef.current;
    if (vid && vid.srcObject) {
      const stream = vid.srcObject as MediaStream;
      stream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore
        }
      });
      vid.srcObject = null;
    }

    torchOnRef.current = false;
    setTorchOn(false);
    setTorchSupported(false);
  };

  useEffect(() => {
    if (!isScanning) {
      stopCameraResources();
      setIsInitializing(false);
      return;
    }

    let cancelled = false;
    const reader = new BrowserQRCodeReader(undefined, {
      delayBetweenScanAttempts: 120,
      delayBetweenScanSuccess: 300,
    });

    async function initCamera() {
      setIsInitializing(true);
      setCameraError(null);

      if (typeof navigator === 'undefined' || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setIsInitializing(false);
        setCameraError('Camera API unavailable. Ensure you opened this page over HTTPS (or use Manual Search / QR Image Upload).');
        return;
      }

      const videoEl = videoRef.current;
      if (!videoEl) {
        setIsInitializing(false);
        return;
      }

      try {
        const controls = await reader.decodeFromConstraints(
          {
            audio: false,
            video: {
              facingMode: { ideal: facingMode },
              width: { ideal: 1280 },
              height: { ideal: 720 },
            },
          },
          videoEl,
          (result) => {
            if (cancelled || !result) return;
            const decodedText = result.getText().trim();
            if (!decodedText) return;

            const now = Date.now();
            const isCooldownRepeat =
              decodedText === lastScanRef.current.code &&
              now - lastScanRef.current.at < 3500;

            if (isBusyRef.current || isCooldownRepeat) return;

            lastScanRef.current = { code: decodedText, at: now };
            onScanCodeRef.current(decodedText);
          }
        );

        if (cancelled) {
          controls.stop();
          return;
        }

        controlsRef.current = controls;

        // Inspect MediaStreamTrack for torch / flashlight capability (Android Chrome & iOS WebKit)
        const stream = videoEl.srcObject as MediaStream | null;
        if (stream) {
          const track = stream.getVideoTracks()[0];
          if (track) {
            activeTrackRef.current = track;
            try {
              const caps = typeof track.getCapabilities === 'function'
                ? (track.getCapabilities() as MediaTrackCapabilities & { torch?: boolean })
                : undefined;
              setTorchSupported(Boolean(caps?.torch || BrowserQRCodeReader.mediaStreamIsTorchCompatibleTrack(track)));
            } catch {
              setTorchSupported(false);
            }
          }
        }
      } catch (err: any) {
        if (cancelled) return;
        const name = err?.name || '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setCameraError('Camera permission denied. Allow camera access in browser settings or upload a QR image / enter the code manually.');
        } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
          setCameraError('No camera detected on this device. Use "Scan Image" or type the Registration Code manually.');
        } else {
          setCameraError(err?.message || 'Unable to start camera stream. Try switching camera or refreshing permission.');
        }
      } finally {
        if (!cancelled) {
          setIsInitializing(false);
        }
      }
    }

    initCamera();

    return () => {
      cancelled = true;
      stopCameraResources();
    };
  }, [facingMode, isScanning, retryCounter]);

  const handleToggleTorch = async () => {
    const next = !torchOn;
    try {
      if (controlsRef.current?.switchTorch) {
        await controlsRef.current.switchTorch(next);
        torchOnRef.current = next;
        setTorchOn(next);
        return;
      }
      if (activeTrackRef.current) {
        await activeTrackRef.current.applyConstraints({
          advanced: [{ torch: next } as MediaTrackConstraintSet],
        });
        torchOnRef.current = next;
        setTorchOn(next);
      }
    } catch {
      onScanErrorToast?.('Flashlight toggle is not supported by this browser/lens.');
    }
  };

  const handleSwitchCamera = () => {
    setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'));
  };

  const handleImageFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const objectUrl = URL.createObjectURL(file);
    try {
      const reader = new BrowserQRCodeReader();
      const res = await reader.decodeFromImageUrl(objectUrl);
      const text = res.getText().trim();
      if (text) {
        lastScanRef.current = { code: text, at: Date.now() };
        onScanCodeRef.current(text);
      } else {
        onScanErrorToast?.('No readable QR code found in the selected image.');
      }
    } catch {
      onScanErrorToast?.('Could not decode a QR code from that image. Try cropping closer to the QR square.');
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  };

  return (
    <div className="space-y-3">
      {/* Live Viewfinder Frame */}
      <div className="relative w-full aspect-[4/3] sm:aspect-video rounded-3xl overflow-hidden bg-slate-950 border-[2px] border-slate-900 shadow-inner">
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          className={`w-full h-full object-cover ${facingMode === 'user' ? 'scale-x-[-1]' : ''} ${!isScanning || cameraError ? 'opacity-20' : 'opacity-100'}`}
        />

        {/* Scanning Reticle Overlay */}
        {isScanning && !cameraError && !isInitializing && (
          <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
            <div className="w-52 h-52 sm:w-60 sm:h-60 relative">
              <span className="absolute top-0 left-0 w-8 h-8 border-t-4 border-l-4 border-[#CCFF00] rounded-tl-xl" />
              <span className="absolute top-0 right-0 w-8 h-8 border-t-4 border-r-4 border-[#CCFF00] rounded-tr-xl" />
              <span className="absolute bottom-0 left-0 w-8 h-8 border-b-4 border-l-4 border-[#CCFF00] rounded-bl-xl" />
              <span className="absolute bottom-0 right-0 w-8 h-8 border-b-4 border-r-4 border-[#CCFF00] rounded-br-xl" />
              <div className="absolute inset-x-3 top-1/2 h-0.5 bg-[#CCFF00]/80 shadow-[0_0_12px_#CCFF00] animate-pulse" />
            </div>

            <div className="absolute top-3 left-3 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-950/75 backdrop-blur-sm text-[10px] font-mono font-bold text-[#CCFF00] border border-white/15">
              <span className="w-2 h-2 rounded-full bg-[#CCFF00] animate-ping" />
              <span>{isBusy ? 'VERIFYING...' : 'LIVE SCAN ACTIVE'}</span>
            </div>
          </div>
        )}

        {/* Initializing Spinner */}
        {isScanning && isInitializing && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/80 text-white p-4 text-center">
            <Loader2 className="w-7 h-7 text-[#CCFF00] animate-spin mb-2" />
            <span className="font-mono text-xs font-bold">Starting camera scanner...</span>
            <span className="font-mono text-[10px] text-slate-400 mt-1">Accept camera permission prompt if shown</span>
          </div>
        )}

        {/* Paused Overlay */}
        {!isScanning && !cameraError && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/80 text-white p-4 text-center">
            <CameraOff className="w-8 h-8 text-slate-400 mb-2" />
            <span className="font-headline font-bold text-sm uppercase">Camera Paused</span>
            <button
              type="button"
              onClick={() => setIsScanning(true)}
              className="mt-3 inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#CCFF00] text-slate-950 font-mono text-xs font-bold border border-slate-900"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Resume Camera</span>
            </button>
          </div>
        )}

        {/* Error Overlay */}
        {cameraError && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/90 text-white p-5 text-center">
            <AlertTriangle className="w-8 h-8 text-amber-400 mb-2" />
            <p className="font-mono text-xs text-slate-200 max-w-sm leading-relaxed">{cameraError}</p>
            <button
              type="button"
              onClick={() => {
                setIsScanning(true);
                setRetryCounter((c) => c + 1);
              }}
              className="mt-3 inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white text-slate-950 font-mono text-xs font-bold border border-slate-900 hover:bg-[#FEF08A]"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry Camera</span>
            </button>
          </div>
        )}
      </div>

      {/* Camera Action Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setIsScanning((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-slate-100 border-[1.5px] border-slate-900 font-mono text-xs font-bold text-slate-900 shadow-xs transition-colors"
          >
            {isScanning ? <Pause className="w-3.5 h-3.5 text-slate-700" /> : <Camera className="w-3.5 h-3.5 text-[#2B59FF]" />}
            <span>{isScanning ? 'Pause Cam' : 'Start Cam'}</span>
          </button>

          <button
            type="button"
            onClick={handleSwitchCamera}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-slate-100 border-[1.5px] border-slate-900 font-mono text-xs font-bold text-slate-900 shadow-xs transition-colors"
            title="Switch Front / Rear Camera"
          >
            <RefreshCw className="w-3.5 h-3.5 text-[#2B59FF]" />
            <span>{facingMode === 'environment' ? 'Back Cam' : 'Front Cam'}</span>
          </button>

          {torchSupported && isScanning && !cameraError && (
            <button
              type="button"
              onClick={handleToggleTorch}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border-[1.5px] border-slate-900 font-mono text-xs font-bold shadow-xs transition-colors ${
                torchOn ? 'bg-[#FEF08A] text-slate-950' : 'bg-white hover:bg-slate-100 text-slate-900'
              }`}
              title="Toggle Flashlight / Torch"
            >
              <Flashlight className="w-3.5 h-3.5" />
              <span>{torchOn ? 'Flash ON' : 'Flash'}</span>
            </button>
          )}
        </div>

        {/* Upload Screenshot / Pass Image Fallback */}
        <div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleImageFileUpload}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#E0E7FF] hover:bg-blue-200 border-[1.5px] border-slate-900 font-mono text-xs font-bold text-[#2B59FF] shadow-xs transition-colors"
            title="Decode QR from a screenshot or saved pass PNG"
          >
            <ImageUp className="w-3.5 h-3.5" />
            <span>Scan Image</span>
          </button>
        </div>
      </div>
    </div>
  );
};
