import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import type { Card } from "../lib/board";

async function thumbnail(link: string, signal: AbortSignal) {
  const url = new URL(link);
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password
  )
    throw new Error("Use a public HTTP or HTTPS link.");
  if (/\.(png|jpe?g|webp|gif|avif)$/i.test(url.pathname)) return url.href;
  let video = "";
  if (url.hostname === "youtu.be") video = url.pathname.slice(1);
  if (
    ["youtube.com", "www.youtube.com", "m.youtube.com"].includes(url.hostname)
  )
    video =
      url.searchParams.get("v") ||
      url.pathname.match(/^\/(?:shorts|embed)\/([^/]+)/)?.[1] ||
      "";
  if (/^[\w-]{11}$/.test(video))
    return "https://i.ytimg.com/vi/" + video + "/hqdefault.jpg";
  const response = await fetch(
    "https://api.microlink.io/?url=" + encodeURIComponent(url.href),
    { signal, referrerPolicy: "no-referrer" },
  );
  if (!response.ok)
    throw new Error(
      "The preview service is unavailable. Try an image link or upload a picture.",
    );
  const result = await response.json();
  const image = result.data?.image?.url;
  if (typeof image !== "string" || !/^https?:\/\//i.test(image))
    throw new Error(
      "This page has no preview picture. Try an image link or upload a picture.",
    );
  return image;
}

async function resize(file: File) {
  if (
    ![
      "image/jpeg",
      "image/png",
      "image/webp",
      "image/gif",
      "image/avif",
    ].includes(file.type) ||
    file.size > 12 * 1024 * 1024
  )
    throw new Error("Choose a JPG, PNG, WebP, GIF, or AVIF image under 12 MB.");
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 800 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Could not read this picture.");
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.78, 0.55, 0.35]) {
      const image = canvas.toDataURL("image/webp", quality);
      if (image.length < 260000) return image;
    }
    throw new Error("Choose a smaller picture.");
  } finally {
    bitmap.close();
  }
}

export default function CoverPicker({
  cover,
  art,
  pasted,
  onChange,
  onBusy,
}: {
  cover: Card["cover"];
  art: Card["art"];
  pasted: { url: string } | null;
  onChange: (value: Card["cover"]) => void;
  onBusy: (value: boolean) => void;
}) {
  const [link, setLink] = useState(cover?.source || "");
  const [request, setRequest] = useState<
    { url: string } | { file: File } | null
  >(null);
  const [message, setMessage] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (pasted) {
      setLink(pasted.url);
      setRequest(pasted);
    }
  }, [pasted]);
  useEffect(() => {
    if (!request) return;
    const controller = new AbortController();
    let active = true;
    const timer = setTimeout(() => controller.abort(), 12000);
    async function load() {
      if (!request) return;
      onBusy(true);
      setMessage("Preparing cover…");
      try {
        const value =
          "file" in request
            ? { image: await resize(request.file) }
            : {
                image: await thumbnail(request.url, controller.signal),
                source: request.url,
              };
        if (active) {
          onChange(value);
          setMessage("");
        }
      } catch (e) {
        if (active)
          setMessage(
            e instanceof TypeError || controller.signal.aborted
              ? "Preview unavailable. Check the link or upload a picture."
              : e instanceof Error
                ? e.message
                : "Could not load this cover.",
          );
      } finally {
        clearTimeout(timer);
        if (active) onBusy(false);
      }
    }
    load();
    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
      onBusy(false);
    };
  }, [request, onChange, onBusy]);
  return (
    <fieldset className="cover-picker">
      <legend>Cover picture</legend>
      {(cover || art) && (
        <div className="chosen-cover">
          {cover ? (
            <Image
              width={640}
              height={240}
              alt="Task cover preview"
              src={cover.image}
              unoptimized
              referrerPolicy="no-referrer"
              onError={() =>
                setMessage(
                  "This image could not be displayed. Replace it or remove the cover.",
                )
              }
            />
          ) : (
            <span className={"cover " + art} />
          )}
          <button
            type="button"
            className="btn"
            onClick={() => {
              setRequest(null);
              onChange(undefined);
              setLink("");
              setMessage("");
            }}
          >
            Remove cover
          </button>
        </div>
      )}
      <div className="cover-buttons">
        <button
          className="btn"
          type="button"
          onClick={() => fileInput.current?.click()}
        >
          Upload picture
        </button>
        <input
          hidden
          ref={fileInput}
          type="file"
          aria-label="Choose a cover picture"
          accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) {
              setLink("");
              setRequest({ file });
            }
            e.target.value = "";
          }}
        />
      </div>
      <label>
        Image or webpage link
        <input
          type="text"
          inputMode="url"
          placeholder="https://…"
          value={link}
          onChange={(e) => setLink(e.target.value)}
          onPaste={(e) => {
            const url = e.clipboardData.getData("text").trim();
            if (url) {
              e.preventDefault();
              setLink(url);
              setRequest({ url });
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              if (link.trim()) setRequest({ url: link.trim() });
            }
          }}
        />
      </label>
      {link.trim() && link.trim() !== cover?.source && (
        <button
          type="button"
          className="btn"
          onClick={() => setRequest({ url: link.trim() })}
        >
          Get preview
        </button>
      )}
      <small>
        Webpage previews use Microlink. Uploaded pictures stay in this browser.
      </small>
      <span role="status">{message}</span>
    </fieldset>
  );
}
