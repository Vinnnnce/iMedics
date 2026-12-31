"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";

/** Lets someone confirm their camera and microphone work before joining. Nothing is sent anywhere. */
export function DeviceCheck() {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [message, setMessage] = useState("");
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (video.current) video.current.srcObject = stream;
    return () => stream?.getTracks().forEach((track) => track.stop());
  }, [stream]);

  async function check() {
    setMessage("");
    try {
      setStream(await navigator.mediaDevices.getUserMedia({ audio: true, video: true }));
      setMessage("Camera and microphone are working.");
    } catch {
      setMessage("We could not open your camera or microphone. Allow access in your browser settings. Audio calls only need the microphone.");
    }
  }

  return (
    <div className="space-y-2">
      <Button type="button" size="touch" variant="ghost" onClick={stream ? () => setStream(null) : check}>{stream ? "Close preview" : "Check camera and microphone"}</Button>
      {stream && <video ref={video} autoPlay playsInline muted className="w-48 rounded-lg" />}
      {message && <p role="status" className="text-xs text-muted-foreground">{message}</p>}
    </div>
  );
}
