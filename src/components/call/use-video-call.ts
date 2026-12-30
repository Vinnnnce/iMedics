"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { LocalAudioTrack, LocalVideoTrack, RemoteParticipant, RemoteTrack, RemoteVideoTrack, Room } from "twilio-video";

export type CallState = "idle" | "connecting" | "connected" | "reconnecting" | "left";

const VIDEO_CONSTRAINTS = { width: 640, height: 360, frameRate: 24 } as const;

/** Twilio room lifecycle. `videoOn` covers both directions, so audio-only mode saves data both ways. */
type Credentials = { token: string; roomName: string };

export function useVideoCall(getCredentials: () => Promise<Credentials>, initialVideoOn = false) {
  const [state, setState] = useState<CallState>("idle");
  const [videoOn, setVideoOn] = useState(initialVideoOn);
  const [muted, setMuted] = useState(false);
  const [others, setOthers] = useState(0);
  const [weakNetwork, setWeakNetwork] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);

  const roomRef = useRef<Room | null>(null);
  const cameraRef = useRef<LocalVideoTrack | null>(null);
  const localRef = useRef<HTMLDivElement>(null);
  const remoteRef = useRef<HTMLDivElement>(null);
  const videoOnRef = useRef(videoOn);

  const attach = useCallback((track: RemoteTrack) => {
    if (track.kind === "data") return;
    if (track.kind === "video" && !videoOnRef.current) (track as RemoteVideoTrack).switchOff();
    const element = track.attach();
    element.className = "w-full rounded-lg";
    remoteRef.current?.appendChild(element);
  }, []);

  const detach = useCallback((track: RemoteTrack) => {
    if (track.kind !== "data") track.detach().forEach((element) => element.remove());
  }, []);

  const startCamera = useCallback(async (room: Room) => {
    const { createLocalVideoTrack } = await import("twilio-video");
    const track = await createLocalVideoTrack(VIDEO_CONSTRAINTS);
    cameraRef.current = track;
    await room.localParticipant.publishTrack(track);
    const element = track.attach();
    element.className = "w-full rounded-lg";
    localRef.current?.replaceChildren(element);
  }, []);

  const stopCamera = useCallback(() => {
    const track = cameraRef.current;
    if (!track) return;
    roomRef.current?.localParticipant.unpublishTrack(track);
    track.stop();
    track.detach().forEach((element) => element.remove());
    cameraRef.current = null;
  }, []);

  const join = useCallback(async () => {
    setError(null);
    setState("connecting");
    let microphone: LocalAudioTrack | null = null;
    try {
      const { connect, createLocalAudioTrack } = await import("twilio-video");
      const audio = await createLocalAudioTrack();
      microphone = audio;
      const { token, roomName } = await getCredentials();
      const room = await connect(token, {
        name: roomName,
        tracks: [audio],
        networkQuality: { local: 1, remote: 0 },
        bandwidthProfile: { video: { contentPreferencesMode: "manual", clientTrackSwitchOffControl: "manual" } },
      });
      roomRef.current = room;

      const watch = (participant: RemoteParticipant) => {
        setOthers(room.participants.size);
        participant.on("trackSubscribed", attach);
        participant.on("trackUnsubscribed", detach);
        participant.tracks.forEach((publication) => {
          if ("track" in publication && publication.track) attach(publication.track as RemoteTrack);
        });
      };
      room.participants.forEach(watch);
      room.on("participantConnected", watch);
      room.on("participantDisconnected", () => setOthers(room.participants.size));
      const announce = (on: boolean) => {
        setRecording(on);
        if (on && "speechSynthesis" in window) window.speechSynthesis.speak(new SpeechSynthesisUtterance("This call is now being recorded."));
      };
      room.on("recordingStarted", () => announce(true));
      room.on("recordingStopped", () => announce(false));
      if (room.isRecording) announce(true);
      room.on("reconnecting", () => setState("reconnecting"));
      room.on("reconnected", () => setState("connected"));
      room.on("disconnected", () => {
        audio.stop();
        stopCamera();
        remoteRef.current?.replaceChildren();
        roomRef.current = null;
        setState("left");
        setRecording(false);
      });
      room.localParticipant.on("networkQualityLevelChanged", (level: number) => setWeakNetwork(level <= 2));

      setState("connected");
      if (videoOnRef.current) await startCamera(room).catch(() => setError("Camera unavailable. You are connected with audio."));
    } catch (cause) {
      microphone?.stop();
      setState("idle");
      setError(cause instanceof Error ? cause.message : "Could not join the call");
    }
  }, [getCredentials, attach, detach, startCamera, stopCamera]);

  const toggleVideo = useCallback(async () => {
    const next = !videoOnRef.current;
    videoOnRef.current = next;
    setVideoOn(next);
    const room = roomRef.current;
    if (!room) return;
    room.participants.forEach((p) => p.videoTracks.forEach(({ track }) => (next ? track?.switchOn() : track?.switchOff())));
    if (next) await startCamera(room).catch(() => setError("Camera unavailable"));
    else stopCamera();
  }, [startCamera, stopCamera]);

  const toggleMute = useCallback(() => {
    roomRef.current?.localParticipant.audioTracks.forEach(({ track }) => (muted ? track.enable() : track.disable()));
    setMuted(!muted);
  }, [muted]);

  const leave = useCallback(() => roomRef.current?.disconnect(), []);
  useEffect(() => () => void roomRef.current?.disconnect(), []);

  return { recording, state, videoOn, muted, others, weakNetwork, error, localRef, remoteRef, join, leave, toggleVideo, toggleMute };
}
