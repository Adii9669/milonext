import React, { useState } from "react";
import { X } from "lucide-react";

export interface ParsedGoogleMapsLink {
  url: string;
  label?: string;
  lat?: number;
  lon?: number;
  dms?: string;
  title: string;
  domain: string;
  tileUrl?: string;
  pinXPercent?: number;
  pinYPercent?: number;
}

const MAPS_URL_REGEX =
  /https?:\/\/(?:www\.)?(?:google\.[a-z.]+\/maps[^\s]*|maps\.google\.[a-z.]+[^\s]*|maps\.app\.goo\.gl\/[^\s]+)/i;

function toDmsComponent(value: number, posHemisphere: string, negHemisphere: string): string {
  const hemisphere = value >= 0 ? posHemisphere : negHemisphere;
  const abs = Math.abs(value);
  const deg = Math.floor(abs);
  const minFloat = (abs - deg) * 60;
  const min = Math.floor(minFloat);
  const sec = ((minFloat - min) * 60).toFixed(1);
  return `${deg}°${String(min).padStart(2, "0")}'${sec}"${hemisphere}`;
}

export function formatCoordinatesDms(lat: number, lon: number): string {
  return `${toDmsComponent(lat, "N", "S")} ${toDmsComponent(lon, "E", "W")}`;
}

function getOsmTileInfo(lat: number, lon: number, zoom = 15) {
  const n = 2 ** zoom;
  const xFloat = ((lon + 180) / 360) * n;
  const latRad = (lat * Math.PI) / 180;
  const yFloat =
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;

  const xTile = Math.floor(xFloat);
  const yTile = Math.floor(yFloat);
  const pinXPercent = Math.min(88, Math.max(12, (xFloat - xTile) * 100));
  const pinYPercent = Math.min(88, Math.max(12, (yFloat - yTile) * 100));

  return {
    tileUrl: `https://tile.openstreetmap.org/${zoom}/${xTile}/${yTile}.png`,
    pinXPercent,
    pinYPercent,
  };
}

function extractCoordinatesFromUrl(url: string): { lat: number; lon: number } | null {
  try {
    const parsed = new URL(url);
    const queryParam =
      parsed.searchParams.get("query") ||
      parsed.searchParams.get("q") ||
      parsed.searchParams.get("ll");

    if (queryParam) {
      const match = queryParam.match(/(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/);
      if (match) {
        const lat = Number(match[1]);
        const lon = Number(match[2]);
        if (Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
          return { lat, lon };
        }
      }
    }

    const atMatch = parsed.pathname.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
    if (atMatch) {
      const lat = Number(atMatch[1]);
      const lon = Number(atMatch[2]);
      if (Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
        return { lat, lon };
      }
    }
  } catch {
    // Ignore malformed URLs
  }
  return null;
}

export function parseGoogleMapsLink(text: string): ParsedGoogleMapsLink | null {
  if (!text) return null;

  let label: string | undefined;
  const lines = text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines[0]?.startsWith("Place:")) {
    const rawLabel = lines[0].replace(/^Place:\s*/i, "").trim();
    if (rawLabel) label = rawLabel;
  }

  const urlMatch = text.match(MAPS_URL_REGEX);
  const url = urlMatch?.[0];
  if (!url) return null;

  let domain = "www.google.com";
  try {
    domain = new URL(url).hostname || "www.google.com";
  } catch {
    domain = "www.google.com";
  }

  const coords = extractCoordinatesFromUrl(url);
  const dms = coords ? formatCoordinatesDms(coords.lat, coords.lon) : undefined;
  const tile = coords ? getOsmTileInfo(coords.lat, coords.lon) : undefined;

  return {
    url,
    label,
    lat: coords?.lat,
    lon: coords?.lon,
    dms,
    title: label || dms || "Google Maps",
    domain,
    tileUrl: tile?.tileUrl,
    pinXPercent: tile?.pinXPercent ?? 50,
    pinYPercent: tile?.pinYPercent ?? 50,
  };
}

function MapPinSvg({ xPercent = 50, yPercent = 50 }: { xPercent?: number; yPercent?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="w-5 h-5 drop-shadow-[0_2px_3px_rgba(0,0,0,0.55)] pointer-events-none"
      style={{
        position: "absolute",
        left: `${xPercent}%`,
        top: `${yPercent}%`,
        transform: "translate(-50%, -90%)",
      }}
    >
      <path
        d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7z"
        fill="#EA4335"
        stroke="#FFFFFF"
        strokeWidth="1.5"
      />
      <circle cx="12" cy="9" r="2.5" fill="#7F1D1D" />
    </svg>
  );
}

function MapThumbnail({ parsed }: { parsed: ParsedGoogleMapsLink }) {
  const [tileError, setTileError] = useState(false);

  return (
    <div className="relative w-14 h-14 shrink-0 rounded-lg overflow-hidden bg-[#ECE8DF] border border-white/10 select-none">
      {parsed.tileUrl && !tileError ? (
        <img
          src={parsed.tileUrl}
          alt={parsed.title}
          loading="lazy"
          onError={() => setTileError(true)}
          className="w-full h-full object-cover"
        />
      ) : (
        <svg viewBox="0 0 56 56" className="w-full h-full">
          <rect width="56" height="56" fill="#E8E3D8" />
          <path d="M0 16 L56 10 M0 38 L56 44 M18 0 L12 56 M39 0 L45 56" stroke="#FFFFFF" strokeWidth="3.5" />
          <path d="M0 27 L56 27 M28 0 L28 56" stroke="#F8D57E" strokeWidth="2.5" />
          <rect x="4" y="4" width="12" height="9" rx="2" fill="#C7E3B6" />
          <rect x="40" y="39" width="12" height="12" rx="2" fill="#B8D9F2" />
        </svg>
      )}
      <MapPinSvg xPercent={parsed.pinXPercent} yPercent={parsed.pinYPercent} />
    </div>
  );
}

interface GoogleMapsPreviewCardProps {
  parsed: ParsedGoogleMapsLink;
  variant: "composer" | "bubble";
  isMine?: boolean;
  onDismiss?: () => void;
}

export const GoogleMapsPreviewCard: React.FC<GoogleMapsPreviewCardProps> = ({
  parsed,
  variant,
  isMine = false,
  onDismiss,
}) => {
  if (variant === "composer") {
    return (
      <div className="mb-2 flex items-center gap-3 p-2 rounded-xl bg-[#18181D] border border-[#2C2C36] shadow-sm">
        <MapThumbnail parsed={parsed} />
        <div className="min-w-0 flex-1">
          <p className="text-xs sm:text-[13px] font-semibold text-[#F4F4F5] truncate">
            {parsed.title}
          </p>
          <p className="text-[11px] text-[#9A9AA6] truncate">
            {parsed.dms && parsed.label ? `${parsed.dms} · ${parsed.domain}` : parsed.domain}
          </p>
        </div>
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss link preview"
            className="p-1.5 rounded-lg text-[#9A9AA6] hover:text-white hover:bg-white/10 transition-colors shrink-0"
          >
            <X size={16} />
          </button>
        )}
      </div>
    );
  }

  return (
    <a
      href={parsed.url}
      target="_blank"
      rel="noopener noreferrer"
      className={`flex items-center gap-3 p-2 rounded-xl border transition-colors ${
        isMine
          ? "bg-black/25 border-white/15 hover:bg-black/35 text-white"
          : "bg-[#17171B] border-[#2C2C36] hover:border-[#6E53CC]/60 text-[#F4F4F5]"
      }`}
    >
      <MapThumbnail parsed={parsed} />
      <div className="min-w-0 flex-1">
        <p className="text-xs sm:text-[13px] font-semibold truncate">{parsed.title}</p>
        <p
          className={`text-[11px] truncate ${
            isMine ? "text-white/75" : "text-[#9A9AA6]"
          }`}
        >
          {parsed.dms && parsed.label ? `${parsed.dms} · ${parsed.domain}` : parsed.domain}
        </p>
      </div>
    </a>
  );
};
