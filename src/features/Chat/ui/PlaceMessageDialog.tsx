"use client";

import React, { FormEvent, useEffect, useMemo, useState } from "react";
import {
  ExternalLink,
  Loader2,
  MapPin,
  Navigation,
  Search,
  X,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/src/shared/components/ui/dialog";

interface PlaceResult {
  id: string;
  name: string;
  subtitle: string;
  lat: number;
  lon: number;
}

interface PhotonFeature {
  geometry?: {
    coordinates?: [number, number];
  };
  properties?: {
    osm_id?: number;
    name?: string;
    street?: string;
    housenumber?: string;
    city?: string;
    town?: string;
    village?: string;
    state?: string;
    country?: string;
  };
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (place: string) => void;
}

function buildGoogleMapsUrl(place: PlaceResult | null, fallbackQuery: string): string {
  if (place) {
    return `https://www.google.com/maps/search/?api=1&query=${place.lat},${place.lon}`;
  }
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fallbackQuery.trim())}`;
}

function formatPhotonFeature(feature: PhotonFeature, index: number): PlaceResult | null {
  const coords = feature.geometry?.coordinates;
  const props = feature.properties;
  if (!coords || coords.length < 2 || !props) return null;

  const [lon, lat] = coords;
  const streetLine = [props.housenumber, props.street].filter(Boolean).join(" ").trim();
  const locality = props.city || props.town || props.village;
  const name = props.name || streetLine || locality || props.country || "Selected location";
  const subtitleParts = [
    name !== streetLine ? streetLine : "",
    name !== locality ? locality : "",
    props.state,
    name !== props.country ? props.country : "",
  ].filter(Boolean);

  return {
    id: `${props.osm_id ?? index}-${lat}-${lon}`,
    name,
    subtitle: subtitleParts.join(", "),
    lat,
    lon,
  };
}

export function PlaceMessageDialog({ open, onOpenChange, onSubmit }: Props) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PlaceResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [selectedPlace, setSelectedPlace] = useState<PlaceResult | null>(null);
  const [submitError, setSubmitError] = useState("");

  const resetState = () => {
    setQuery("");
    setResults([]);
    setSearching(false);
    setSearchError("");
    setSelectedPlace(null);
    setSubmitError("");
  };

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) resetState();
    onOpenChange(nextOpen);
  };

  // Debounced free place search via Photon (OpenStreetMap)
  useEffect(() => {
    const trimmed = query.trim();
    if (!open || trimmed.length < 2 || selectedPlace) {
      setResults([]);
      setSearching(false);
      setSearchError("");
      return;
    }

    const controller = new AbortController();
    setSearching(true);
    setSearchError("");

    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `https://photon.komoot.io/api/?q=${encodeURIComponent(trimmed)}&limit=6`,
          { signal: controller.signal }
        );
        if (!res.ok) throw new Error("Place search unavailable right now.");
        const data = (await res.json()) as { features?: PhotonFeature[] };
        const parsed = (data.features ?? [])
          .map((f, idx) => formatPhotonFeature(f, idx))
          .filter((item): item is PlaceResult => item !== null);
        setResults(parsed);
      } catch (err: unknown) {
        if ((err as { name?: string })?.name === "AbortError") return;
        setResults([]);
        setSearchError("Could not search places. You can still share a custom location name.");
      } finally {
        if (!controller.signal.aborted) setSearching(false);
      }
    }, 300);

    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [open, query, selectedPlace]);

  const mapsUrl = useMemo(() => {
    if (!selectedPlace && !query.trim()) return "";
    return buildGoogleMapsUrl(selectedPlace, query);
  }, [selectedPlace, query]);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const fallback = query.trim();
    if (!selectedPlace && !fallback) {
      setSubmitError("Search and select a place, or enter a location name.");
      return;
    }

    const label = selectedPlace
      ? selectedPlace.subtitle
        ? `${selectedPlace.name} (${selectedPlace.subtitle})`
        : selectedPlace.name
      : fallback;

    const url = buildGoogleMapsUrl(selectedPlace, fallback);
    onSubmit(`${label}\n${url}`);
    handleOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-[480px] bg-[#16161C] border border-[#2C2C38] text-[#F4F4F5] p-0 overflow-hidden shadow-2xl [&_[data-slot='dialog-close']]:text-[#A1A1AA] [&_[data-slot='dialog-close']]:hover:text-white">
        <form onSubmit={handleSubmit} className="flex flex-col">
          {/* Header */}
          <DialogHeader className="px-6 pt-5 pb-4 border-b border-[#262630] bg-[#1A1A22] text-left">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#6E53CC]/20 border border-[#6E53CC]/40 text-[#A78BFA] flex items-center justify-center shrink-0">
                <MapPin size={17} />
              </div>
              <div>
                <DialogTitle className="text-base font-semibold text-[#F4F4F5]">
                  Share a Place
                </DialogTitle>
                <DialogDescription className="text-xs text-[#A1A1AA] mt-0.5">
                  Search any place to share a Google Maps link in chat.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          {/* Body */}
          <div className="px-6 py-5 space-y-4 max-h-[68vh] overflow-y-auto oc-scroll">
            {/* Search Input */}
            <div className="space-y-1.5">
              <label
                htmlFor="place-search-input"
                className="block text-xs font-semibold text-[#E4E4E7]"
              >
                Search place or address
              </label>
              <div className="flex items-center gap-2 rounded-lg bg-[#202028] border border-[#323240] px-3 py-2 focus-within:border-[#6E53CC] focus-within:ring-1 focus-within:ring-[#6E53CC] transition-all">
                <Search size={15} className="text-[#A78BFA] shrink-0" />
                <input
                  id="place-search-input"
                  type="text"
                  autoFocus
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    if (selectedPlace) setSelectedPlace(null);
                    if (submitError) setSubmitError("");
                  }}
                  placeholder="Search cafe, landmark, or city..."
                  className="w-full bg-transparent text-sm text-[#F4F4F5] placeholder:text-[#71717A] outline-none"
                />
                {searching && (
                  <Loader2 size={14} className="animate-spin text-[#A78BFA] shrink-0" />
                )}
                {(query || selectedPlace) && !searching && (
                  <button
                    type="button"
                    onClick={resetState}
                    aria-label="Clear search"
                    className="p-0.5 rounded text-[#71717A] hover:text-[#F4F4F5] cursor-pointer"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
            </div>

            {/* Live Search Results */}
            {!selectedPlace && query.trim().length >= 2 && (
              <div className="rounded-lg border border-[#282832] bg-[#1A1A21] max-h-48 overflow-y-auto oc-scroll divide-y divide-[#25252E]">
                {searching && results.length === 0 ? (
                  <p className="px-3 py-4 text-xs text-center text-[#A1A1AA]">
                    Searching places...
                  </p>
                ) : searchError ? (
                  <p className="px-3 py-3 text-xs text-[#A1A1AA]">{searchError}</p>
                ) : results.length === 0 ? (
                  <p className="px-3 py-4 text-xs text-center text-[#71717A]">
                    No matching places found. You can still share &ldquo;{query.trim()}&rdquo; as a Google Maps search link.
                  </p>
                ) : (
                  results.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setSelectedPlace(item);
                        setQuery(item.name);
                        setSubmitError("");
                      }}
                      className="w-full flex items-start gap-2.5 px-3 py-2.5 text-left hover:bg-[#22222C] transition-colors cursor-pointer"
                    >
                      <MapPin size={15} className="text-[#A78BFA] shrink-0 mt-0.5" />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-[#F4F4F5] truncate">
                          {item.name}
                        </p>
                        {item.subtitle && (
                          <p className="text-[11px] text-[#A1A1AA] truncate mt-0.5">
                            {item.subtitle}
                          </p>
                        )}
                      </div>
                    </button>
                  ))
                )}
              </div>
            )}

            {/* Selected Place Preview Card */}
            {(selectedPlace || query.trim().length > 0) && mapsUrl && (
              <div className="p-3.5 rounded-xl bg-[#1D1D25] border border-[#6E53CC]/35 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div className="w-7 h-7 rounded-lg bg-[#6E53CC]/20 text-[#A78BFA] flex items-center justify-center shrink-0 mt-0.5">
                      <Navigation size={14} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#F4F4F5] truncate">
                        {selectedPlace ? selectedPlace.name : query.trim()}
                      </p>
                      <p className="text-[11px] text-[#A1A1AA] truncate mt-0.5">
                        {selectedPlace?.subtitle || "Custom Google Maps search link"}
                      </p>
                      {selectedPlace && (
                        <p className="text-[10px] font-mono text-[#71717A] mt-1">
                          {selectedPlace.lat.toFixed(5)}, {selectedPlace.lon.toFixed(5)}
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                <a
                  href={mapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#A78BFA] hover:text-[#C4B5FD] transition-colors"
                >
                  <span>Preview in Google Maps</span>
                  <ExternalLink size={11} />
                </a>
              </div>
            )}

            {submitError && (
              <p role="alert" className="text-xs text-red-400">
                {submitError}
              </p>
            )}
          </div>

          {/* Footer */}
          <DialogFooter className="px-6 py-4 border-t border-[#262630] bg-[#1A1A22] flex-row items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => handleOpenChange(false)}
              className="px-4 py-2 rounded-lg bg-[#24242E] hover:bg-[#2E2E3A] text-[#E4E4E7] border border-[#323240] text-xs font-semibold transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!selectedPlace && !query.trim()}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-[#6E53CC] hover:bg-[#7E64E0] text-white text-xs font-semibold transition-colors shadow-sm disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              <MapPin size={13} />
              <span>Share Google Maps Link</span>
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
