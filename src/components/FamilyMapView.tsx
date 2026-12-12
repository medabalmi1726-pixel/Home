import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AdvancedMarker,
  APILoadingStatus,
  APIProvider,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useApiLoadingStatus,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  Bookmark,
  Crosshair,
  ExternalLink,
  EyeOff,
  Loader2,
  MapPin,
  Navigation,
  Radio,
  RefreshCw,
  Search,
  Send,
  Star,
  Trash2,
  Users,
} from 'lucide-react';
import { authFetch } from '../firebase';
import { useAutocompleteSuggestions } from '../hooks/useAutocompleteSuggestions';
import type { AvatarColor, LiveLocation } from '../types';
import {
  formatAccuracyLabel,
  formatRelativeTime,
  getInitials,
  LIMITS,
} from '../utils/householdLogic';
import { isSafeExternalUrl } from '../utils/semanticMath';
import { AvatarBadge } from './AvatarBadge';

export interface DiscoveredPlace {
  id: string;
  displayName: string;
  formattedAddress: string;
  location: google.maps.LatLngLiteral;
  rating: number | null;
  userRatingCount: number | null;
  primaryType: string;
  googleMapsURI: string;
}

interface SavedFamilyPlace {
  id: number;
  name: string;
  category: string;
  notes: string;
  googlePlaceId: string;
  addedByName: string;
  addedByUid: string;
}

interface FamilyMapViewProps {
  previewMode: boolean;
  currentUid: string;
  currentUserName: string;
  householdName: string;
  pendingGroceryCount: number;
  liveLocations: LiveLocation[];
  locationBusy: boolean;
  locationError: string | null;
  onStartLiveSharing: (statusNote?: string) => Promise<void>;
  onStopLiveSharing: () => Promise<void>;
  onUpdateStatusNote: (statusNote: string) => Promise<void>;
  onRefreshLivePin: () => Promise<void>;
  onShareLivePinToChat: (loc: LiveLocation) => Promise<void>;
  onSharePlaceToChat: (place: { name: string; address: string }) => Promise<void>;
}

const DEFAULT_CENTER: google.maps.LatLngLiteral = { lat: 12.9716, lng: 77.5946 }; // Bengaluru, India
const DEFAULT_ZOOM = 13;

const PIN_COLOR_HEX: Record<AvatarColor, { bg: string; border: string }> = {
  spruce: { bg: '#14532D', border: '#052E16' },
  indigo: { bg: '#4338CA', border: '#312E81' },
  teal: { bg: '#0F766E', border: '#115E59' },
  amber: { bg: '#B45309', border: '#78350F' },
  rose: { bg: '#BE123C', border: '#881337' },
  slate: { bg: '#334155', border: '#0F172A' },
};

const QUICK_CATEGORIES = [
  { id: 'grocery', label: 'Grocery Stores', query: 'grocery store supermarket' },
  { id: 'produce', label: 'Vegetable Markets', query: 'fresh vegetable fruit market' },
  { id: 'pharmacy', label: 'Pharmacies', query: 'pharmacy medical store' },
  { id: 'hardware', label: 'Hardware & Home', query: 'hardware store home supplies' },
] as const;

function isQuotaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('429') ||
    msg.includes('OVER_QUERY_LIMIT') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('QuotaExceededError')
  );
}

function toLatLngLiteral(
  loc: google.maps.LatLng | google.maps.LatLngLiteral | null | undefined
): google.maps.LatLngLiteral | null {
  if (!loc) return null;
  const lat = typeof loc.lat === 'function' ? loc.lat() : loc.lat;
  const lng = typeof loc.lng === 'function' ? loc.lng() : loc.lng;
  if (typeof lat !== 'number' || typeof lng !== 'number') return null;
  return { lat, lng };
}

interface PlaceMarkerProps {
  place: DiscoveredPlace;
  selected: boolean;
  onSelect: () => void;
  onCloseInfo: () => void;
  onShare: () => void;
  sharingId: string | null;
}

function PlaceMarker({
  place,
  selected,
  onSelect,
  onCloseInfo,
  onShare,
  sharingId,
}: PlaceMarkerProps) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const safeMapsUrl = isSafeExternalUrl(place.googleMapsURI) ? place.googleMapsURI : null;

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={place.location}
        title={place.displayName}
        onClick={onSelect}
        zIndex={selected ? 10 : 1}
      >
        <Pin
          background={selected ? '#14532D' : '#334155'}
          borderColor={selected ? '#052E16' : '#0F172A'}
          glyphColor="#FFFFFF"
          scale={selected ? 1.15 : 0.95}
        />
      </AdvancedMarker>

      {selected && marker && (
        <InfoWindow anchor={marker} onCloseClick={onCloseInfo} maxWidth={280}>
          <div className="p-1 space-y-2 text-slate-900">
            <div>
              <p className="text-sm font-semibold leading-snug">{place.displayName}</p>
              {place.primaryType && (
                <p className="text-[11px] text-slate-500 mt-0.5">{place.primaryType}</p>
              )}
              {place.formattedAddress && (
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  {place.formattedAddress}
                </p>
              )}
            </div>

            {place.rating !== null && (
              <p className="text-xs font-mono tabular-nums text-slate-700">
                Rating: {place.rating.toFixed(1)}
                {place.userRatingCount ? ` (${place.userRatingCount})` : ''}
              </p>
            )}

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                disabled={sharingId === place.id}
                onClick={onShare}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-emerald-900 hover:bg-emerald-950 rounded-md cursor-pointer"
              >
                <Send className="w-3 h-3" aria-hidden="true" />
                <span>{sharingId === place.id ? 'Sharing...' : 'Share in Chat'}</span>
              </button>

              {safeMapsUrl && (
                <a
                  href={safeMapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-md"
                >
                  <span>Maps</span>
                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                </a>
              )}
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

interface FamilyMemberMarkerProps {
  loc: LiveLocation;
  isMe: boolean;
  selected: boolean;
  onSelect: () => void;
  onCloseInfo: () => void;
  onShareToChat: () => void;
}

function FamilyMemberMarker({
  loc,
  isMe,
  selected,
  onSelect,
  onCloseInfo,
  onShareToChat,
}: FamilyMemberMarkerProps) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const palette = PIN_COLOR_HEX[loc.avatarColor] ?? PIN_COLOR_HEX.spruce;
  const mapsDirectionsUrl = `https://www.google.com/maps/search/?api=1&query=${loc.lat},${loc.lng}`;

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: loc.lat, lng: loc.lng }}
        title={`${loc.displayName} (Live location)`}
        onClick={onSelect}
        zIndex={selected ? 25 : isMe ? 20 : 15}
      >
        <Pin
          background={palette.bg}
          borderColor={palette.border}
          glyphColor="#FFFFFF"
          glyphText={getInitials(loc.displayName)}
          scale={selected ? 1.2 : 1.05}
        />
      </AdvancedMarker>

      {selected && marker && (
        <InfoWindow anchor={marker} onCloseClick={onCloseInfo} maxWidth={280}>
          <div className="p-1 space-y-2 text-slate-900">
            <div>
              <p className="text-sm font-semibold leading-snug">
                {isMe ? `${loc.displayName} (You)` : loc.displayName}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5 font-mono tabular-nums">
                Updated {formatRelativeTime(loc.updatedAtMs)} ·{' '}
                {formatAccuracyLabel(loc.accuracyMeters)}
              </p>
              {loc.statusNote && (
                <p className="text-xs text-slate-700 mt-1.5 leading-relaxed">{loc.statusNote}</p>
              )}
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={onShareToChat}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-emerald-900 hover:bg-emerald-950 rounded-md cursor-pointer"
              >
                <Send className="w-3 h-3" aria-hidden="true" />
                <span>Share in Chat</span>
              </button>

              <a
                href={mapsDirectionsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-md"
              >
                <span>Open Maps</span>
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
              </a>
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

function FamilyMapWorkspace({
  previewMode,
  currentUid,
  currentUserName,
  householdName,
  pendingGroceryCount,
  liveLocations,
  locationBusy,
  locationError,
  onStartLiveSharing,
  onStopLiveSharing,
  onUpdateStatusNote,
  onRefreshLivePin,
  onShareLivePinToChat,
  onSharePlaceToChat,
}: FamilyMapViewProps) {
  const map = useMap();
  const placesLib = useMapsLibrary('places');
  const apiStatus = useApiLoadingStatus();

  const [center, setCenter] = useState<google.maps.LatLngLiteral>(DEFAULT_CENTER);
  const [userLocation, setUserLocation] = useState<google.maps.LatLngLiteral | null>(null);
  const [locating, setLocating] = useState(false);

  const [searchInput, setSearchInput] = useState('');
  const [places, setPlaces] = useState<DiscoveredPlace[]>([]);
  const [selectedPlaceId, setSelectedPlaceId] = useState<string | null>(null);
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const [searchingNearby, setSearchingNearby] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [sharingId, setSharingId] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [savedPlaces, setSavedPlaces] = useState<SavedFamilyPlace[]>([]);
  const [selectedMemberUid, setSelectedMemberUid] = useState<string | null>(null);

  const myLiveLoc = useMemo(
    () => liveLocations.find((l) => l.uid === currentUid) ?? null,
    [liveLocations, currentUid]
  );
  const activeSharingPins = useMemo(
    () => liveLocations.filter((l) => l.isSharing),
    [liveLocations]
  );
  const [statusDraft, setStatusDraft] = useState(() => myLiveLoc?.statusNote || '');

  useEffect(() => {
    if (myLiveLoc?.statusNote !== undefined) {
      setStatusDraft(myLiveLoc.statusNote);
    }
  }, [myLiveLoc?.statusNote]);

  useEffect(() => {
    if (previewMode) return;
    let active = true;
    void authFetch('/api/saved-places')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { places?: SavedFamilyPlace[] } | null) => {
        if (active && data?.places) {
          setSavedPlaces(data.places);
        }
      })
      .catch(() => {
        // Silently keep empty list if offline
      });
    return () => {
      active = false;
    };
  }, [previewMode]);

  const {
    suggestions,
    isLoading: autocompleteLoading,
    error: autocompleteError,
    retry: retryAutocomplete,
    resetSession,
  } = useAutocompleteSuggestions(searchInput, center);

  useEffect(() => {
    if (apiStatus === APILoadingStatus.AUTH_FAILURE) {
      window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
    }
  }, [apiStatus]);

  const handleUseMyLocation = useCallback(() => {
    if (!navigator.geolocation) {
      setStatusError('Location access is not supported in this browser.');
      return;
    }
    setLocating(true);
    setStatusError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const next = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setUserLocation(next);
        setCenter(next);
        if (map) {
          map.panTo(next);
          map.setZoom(14);
        }
        setLocating(false);
      },
      () => {
        setStatusError(
          'Location permission was declined. You can search any neighborhood or store below.'
        );
        setLocating(false);
      },
      { enableHighAccuracy: false, timeout: 8000 }
    );
  }, [map]);

  const handleSelectSuggestion = useCallback(
    async (suggestion: google.maps.places.AutocompleteSuggestion) => {
      if (!placesLib || !suggestion.placePrediction) return;
      setStatusError(null);

      try {
        const place = suggestion.placePrediction.toPlace();
        await place.fetchFields({
          fields: [
            'id',
            'displayName',
            'formattedAddress',
            'location',
            'viewport',
            'rating',
            'userRatingCount',
            'googleMapsURI',
            'primaryTypeDisplayName',
          ],
        });

        const coords = toLatLngLiteral(place.location);
        if (coords) {
          const discovered: DiscoveredPlace = {
            id: place.id || `${coords.lat}_${coords.lng}`,
            displayName: place.displayName || suggestion.placePrediction.text.text,
            formattedAddress: place.formattedAddress || '',
            location: coords,
            rating: typeof place.rating === 'number' ? place.rating : null,
            userRatingCount:
              typeof place.userRatingCount === 'number' ? place.userRatingCount : null,
            primaryType: place.primaryTypeDisplayName || '',
            googleMapsURI: place.googleMapsURI || '',
          };

          setPlaces((prev) => [discovered, ...prev.filter((p) => p.id !== discovered.id)].slice(0, 12));
          setSelectedPlaceId(discovered.id);
          setCenter(coords);

          if (map) {
            if (place.viewport) {
              map.fitBounds(place.viewport);
            } else {
              map.panTo(coords);
              map.setZoom(15);
            }
          }
        }
        setSearchInput('');
        resetSession();
      } catch (err) {
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        setStatusError('Unable to load place details. Please try another search.');
      }
    },
    [placesLib, map, resetSession]
  );

  const handleCategorySearch = useCallback(
    async (categoryId: string, textQuery: string) => {
      if (!placesLib) {
        setStatusError('Maps Places service is still loading. Try again in a moment.');
        return;
      }

      setSearchingNearby(true);
      setActiveCategory(categoryId);
      setStatusError(null);

      try {
        const biasPoint = map?.getCenter()
          ? toLatLngLiteral(map.getCenter()) ?? center
          : center;

        const { places: found } = await placesLib.Place.searchByText({
          textQuery,
          fields: [
            'id',
            'displayName',
            'formattedAddress',
            'location',
            'rating',
            'userRatingCount',
            'googleMapsURI',
            'primaryTypeDisplayName',
          ],
          locationBias: {
            center: biasPoint,
            radius: 5000,
          },
          maxResultCount: 8,
          language: 'en',
          region: 'in',
        });

        const mapped: DiscoveredPlace[] = [];
        for (const p of found ?? []) {
          const loc = toLatLngLiteral(p.location);
          if (!loc) continue;
          mapped.push({
            id: p.id || `${loc.lat}_${loc.lng}`,
            displayName: p.displayName || 'Unnamed place',
            formattedAddress: p.formattedAddress || '',
            location: loc,
            rating: typeof p.rating === 'number' ? p.rating : null,
            userRatingCount: typeof p.userRatingCount === 'number' ? p.userRatingCount : null,
            primaryType: p.primaryTypeDisplayName || '',
            googleMapsURI: p.googleMapsURI || '',
          });
        }

        setPlaces(mapped);
        if (mapped.length > 0) {
          setSelectedPlaceId(mapped[0].id);
          if (map) {
            const bounds = new google.maps.LatLngBounds();
            for (const item of mapped) bounds.extend(item.location);
            map.fitBounds(bounds, 48);
          }
        } else {
          setSelectedPlaceId(null);
        }
      } catch (err) {
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        setStatusError('Unable to fetch nearby places right now. Check your network or try again.');
      } finally {
        setSearchingNearby(false);
      }
    },
    [placesLib, map, center]
  );

  const handleSharePlace = async (place: DiscoveredPlace) => {
    setSharingId(place.id);
    try {
      await onSharePlaceToChat({
        name: place.displayName,
        address: place.formattedAddress,
      });
    } finally {
      setSharingId(null);
    }
  };

  const handleBookmarkPlace = async (place: DiscoveredPlace) => {
    if (savedPlaces.some((s) => s.googlePlaceId && s.googlePlaceId === place.id)) return;
    setSavingId(place.id);
    setStatusError(null);
    try {
      if (previewMode) {
        setSavedPlaces((prev) => [
          {
            id: Date.now(),
            name: place.displayName,
            category: place.primaryType || 'Store',
            notes: '',
            googlePlaceId: place.id,
            addedByName: 'Maya',
            addedByUid: currentUid,
          },
          ...prev,
        ]);
        return;
      }
      const res = await authFetch('/api/saved-places', {
        method: 'POST',
        body: JSON.stringify({
          name: place.displayName,
          category: place.primaryType || 'Store',
          notes: '',
          googlePlaceId: place.id,
        }),
      });
      const data = (await res.json()) as { place?: SavedFamilyPlace; error?: string };
      if (!res.ok) {
        setStatusError(data.error || 'Could not save this place.');
        return;
      }
      if (data.place) {
        setSavedPlaces((prev) => [data.place!, ...prev]);
      }
    } catch {
      setStatusError('Unable to save this place right now.');
    } finally {
      setSavingId(null);
    }
  };

  const handleRemoveBookmark = async (savedId: number) => {
    if (previewMode) {
      setSavedPlaces((prev) => prev.filter((p) => p.id !== savedId));
      return;
    }
    try {
      const res = await authFetch(`/api/saved-places/${savedId}`, { method: 'DELETE' });
      if (res.ok) {
        setSavedPlaces((prev) => prev.filter((p) => p.id !== savedId));
      }
    } catch {
      setStatusError('Unable to remove saved place right now.');
    }
  };

  const handleCenterOnMember = useCallback(
    (loc: LiveLocation) => {
      setSelectedMemberUid(loc.uid);
      setSelectedPlaceId(null);
      const target = { lat: loc.lat, lng: loc.lng };
      setCenter(target);
      if (map) {
        map.panTo(target);
        map.setZoom(15);
      }
    },
    [map]
  );

  const handleFitAllFamily = useCallback(() => {
    if (!map || activeSharingPins.length === 0) return;
    if (activeSharingPins.length === 1) {
      handleCenterOnMember(activeSharingPins[0]);
      return;
    }
    const bounds = new google.maps.LatLngBounds();
    for (const pin of activeSharingPins) {
      bounds.extend({ lat: pin.lat, lng: pin.lng });
    }
    map.fitBounds(bounds, 56);
  }, [map, activeSharingPins, handleCenterOnMember]);

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Neighborhood Map &amp; Live Locations
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Opt in to share your live location with verified family members, or search stores and
            markets around {householdName}.
          </p>
        </div>

        <button
          type="button"
          onClick={handleUseMyLocation}
          disabled={locating}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer self-start sm:self-auto"
        >
          {locating ? (
            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
          ) : (
            <Crosshair className="w-4 h-4 text-emerald-800" aria-hidden="true" />
          )}
          <span>{locating ? 'Locating...' : 'Center on me'}</span>
        </button>
      </div>

      {/* Opt-In Live Family Location Control Strip */}
      <section
        aria-label="Family live location sharing"
        className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Radio
                className={`w-4 h-4 ${
                  myLiveLoc?.isSharing ? 'text-emerald-700' : 'text-slate-400'
                }`}
                aria-hidden="true"
              />
              <h3 className="text-sm font-semibold text-slate-900">
                Family Live Locations ({activeSharingPins.length} active)
              </h3>
            </div>
            <p className="text-xs text-slate-500">
              {myLiveLoc?.isSharing
                ? `${currentUserName}, your live pin is visible to household members (${formatAccuracyLabel(myLiveLoc.accuracyMeters)} · updated ${formatRelativeTime(myLiveLoc.updatedAtMs)}).`
                : 'Opt-in only — sharing is off for your account until you turn it on, and stops the moment you click Stop sharing.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="live-location-note-input" className="sr-only">
              Check-in status note
            </label>
            <input
              id="live-location-note-input"
              type="text"
              maxLength={LIMITS.LOCATION_NOTE_MAX}
              value={statusDraft}
              onChange={(e) => setStatusDraft(e.target.value)}
              placeholder="Optional note (e.g., Heading home)"
              className="w-full sm:w-56 px-3 py-2 text-xs text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-800 placeholder:text-slate-400"
            />

            {myLiveLoc?.isSharing ? (
              <>
                <button
                  type="button"
                  disabled={locationBusy}
                  onClick={() => void onUpdateStatusNote(statusDraft)}
                  className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap cursor-pointer"
                >
                  Save note
                </button>
                <button
                  type="button"
                  disabled={locationBusy}
                  onClick={() => void onRefreshLivePin()}
                  className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap cursor-pointer"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${locationBusy ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  <span>Refresh pin</span>
                </button>
                <button
                  type="button"
                  onClick={() => void onStopLiveSharing()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 rounded-lg whitespace-nowrap cursor-pointer"
                >
                  <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Stop sharing</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={locationBusy}
                onClick={() => void onStartLiveSharing(statusDraft)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-emerald-900 hover:bg-emerald-950 disabled:opacity-60 rounded-lg whitespace-nowrap cursor-pointer"
              >
                {locationBusy ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Navigation className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>{locationBusy ? 'Starting...' : 'Share my live location'}</span>
              </button>
            )}
          </div>
        </div>

        {locationError && (
          <p role="alert" className="text-xs text-rose-700">
            {locationError}
          </p>
        )}

        {/* Active Family Member Location Strip */}
        <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {activeSharingPins.length === 0 ? (
            <p className="text-xs text-slate-500">
              No family members are currently sharing a live pin.
            </p>
          ) : (
            <div className="flex flex-wrap items-center gap-2.5">
              {activeSharingPins.map((loc) => {
                const isMe = loc.uid === currentUid;
                const isSelected = selectedMemberUid === loc.uid;
                return (
                  <div
                    key={loc.uid}
                    className={`inline-flex items-center gap-2.5 pl-2.5 pr-2 py-1.5 rounded-lg border transition-colors ${
                      isSelected
                        ? 'bg-emerald-50 border-emerald-800'
                        : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <AvatarBadge name={loc.displayName} color={loc.avatarColor} size="sm" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 leading-tight">
                        {isMe ? `${loc.displayName} (You)` : loc.displayName}
                      </p>
                      <p className="text-[11px] text-slate-500 leading-tight font-mono tabular-nums">
                        {formatRelativeTime(loc.updatedAtMs)}
                        {loc.statusNote ? ` · ${loc.statusNote}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCenterOnMember(loc)}
                      className="px-2 py-1 text-[11px] font-medium text-emerald-900 bg-white border border-slate-200 hover:border-emerald-300 rounded cursor-pointer"
                    >
                      Center
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {activeSharingPins.length > 0 && (
            <button
              type="button"
              onClick={handleFitAllFamily}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap self-start sm:self-auto cursor-pointer"
            >
              <Users className="w-3.5 h-3.5 text-emerald-800" aria-hidden="true" />
              <span>Fit all family</span>
            </button>
          )}
        </div>
      </section>

      {/* Controls Bar: Autocomplete + Category Quick Find */}
      <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="relative">
          <label htmlFor="family-map-place-search" className="sr-only">
            Search for a store, market, or address
          </label>
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            id="family-map-place-search"
            type="text"
            value={searchInput}
            onChange={(e) => {
              setSearchInput(e.target.value);
              if (statusError) setStatusError(null);
            }}
            placeholder="Search a neighborhood, grocery store, or landmark..."
            className="w-full pl-10 pr-10 py-2.5 text-sm text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-emerald-800 placeholder:text-slate-400"
          />
          {autocompleteLoading && (
            <Loader2
              className="w-4 h-4 text-slate-400 animate-spin absolute right-3.5 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
          )}

          {suggestions.length > 0 && (
            <ul
              role="listbox"
              aria-label="Place suggestions"
              className="absolute left-0 right-0 mt-1.5 bg-white border border-slate-200 rounded-xl shadow-lg z-30 divide-y divide-slate-100 max-h-60 overflow-y-auto"
            >
              {suggestions.map((suggestion) => {
                const pred = suggestion.placePrediction;
                if (!pred) return null;
                return (
                  <li key={pred.placeId || pred.text.text}>
                    <button
                      type="button"
                      onClick={() => void handleSelectSuggestion(suggestion)}
                      className="w-full text-left px-4 py-2.5 hover:bg-slate-50 flex items-center gap-2.5 text-sm text-slate-800 cursor-pointer"
                    >
                      <MapPin className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                      <span className="truncate">{pred.text.text}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {QUICK_CATEGORIES.map((cat) => {
              const active = activeCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  disabled={searchingNearby}
                  onClick={() => void handleCategorySearch(cat.id, cat.query)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-emerald-900 text-white border-emerald-900'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>

          {pendingGroceryCount > 0 && (
            <p className="text-xs text-slate-500 font-mono tabular-nums">
              {pendingGroceryCount} grocery {pendingGroceryCount === 1 ? 'item' : 'items'} still
              needed
            </p>
          )}
        </div>

        {(statusError || autocompleteError) && (
          <div role="alert" className="text-xs text-rose-700 flex items-center gap-2">
            <span>{statusError || 'Place suggestions could not be loaded.'}</span>
            {autocompleteError && (
              <button
                type="button"
                onClick={retryAutocomplete}
                className="underline font-medium text-rose-900 cursor-pointer"
              >
                Retry
              </button>
            )}
          </div>
        )}
      </section>

      {/* Map + Live Results Split Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="h-[440px] lg:h-[540px] w-full relative">
            {apiStatus === APILoadingStatus.FAILED || apiStatus === APILoadingStatus.AUTH_FAILURE ? (
              <div className="h-full flex flex-col items-center justify-center p-6 text-center bg-slate-50">
                <MapPin className="w-6 h-6 text-slate-400 mb-2" aria-hidden="true" />
                <p className="text-sm font-medium text-slate-800">Unable to load Google Maps</p>
                <p className="text-xs text-slate-500 mt-1 max-w-sm">
                  Check your network connection or Google Maps API key settings and try reloading.
                </p>
              </div>
            ) : (
              <GoogleMap
                defaultCenter={DEFAULT_CENTER}
                defaultZoom={DEFAULT_ZOOM}
                mapId="DEMO_MAP_ID"
                gestureHandling="greedy"
                internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                onCameraChanged={(ev) => {
                  if (ev.detail.center) {
                    setCenter(ev.detail.center);
                  }
                }}
                style={{ width: '100%', height: '100%' }}
              >
                {userLocation && (
                  <AdvancedMarker position={userLocation} title="Your centered location">
                    <Pin background="#0F766E" borderColor="#115E59" glyphColor="#FFFFFF" />
                  </AdvancedMarker>
                )}

                {activeSharingPins.map((loc) => (
                  <FamilyMemberMarker
                    key={loc.uid}
                    loc={loc}
                    isMe={loc.uid === currentUid}
                    selected={selectedMemberUid === loc.uid}
                    onSelect={() => handleCenterOnMember(loc)}
                    onCloseInfo={() => setSelectedMemberUid(null)}
                    onShareToChat={() => void onShareLivePinToChat(loc)}
                  />
                ))}

                {places.map((place) => (
                  <PlaceMarker
                    key={place.id}
                    place={place}
                    selected={selectedPlaceId === place.id}
                    onSelect={() => {
                      setSelectedPlaceId(place.id);
                      setSelectedMemberUid(null);
                      map?.panTo(place.location);
                    }}
                    onCloseInfo={() => setSelectedPlaceId(null)}
                    onShare={() => void handleSharePlace(place)}
                    sharingId={sharingId}
                  />
                ))}
              </GoogleMap>
            )}
          </div>
        </div>

        {/* Places Sidebar */}
        <section
          aria-label="Discovered places"
          className="bg-white border border-slate-200 rounded-xl flex flex-col max-h-[540px] overflow-hidden"
        >
          <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">Nearby Places</h3>
            {searchingNearby ? (
              <Loader2 className="w-4 h-4 text-emerald-800 animate-spin" aria-hidden="true" />
            ) : (
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {places.length} shown
              </span>
            )}
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
            {places.length === 0 ? (
              <div className="p-6 text-center space-y-1.5">
                <p className="text-sm font-medium text-slate-800">Search or pick a category</p>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Tap &ldquo;Grocery Stores&rdquo;, &ldquo;Vegetable Markets&rdquo;, or search any
                  address above to discover live places from Google Maps.
                </p>
              </div>
            ) : (
              places.map((place) => {
                const isSelected = selectedPlaceId === place.id;
                const safeMapsUrl = isSafeExternalUrl(place.googleMapsURI)
                  ? place.googleMapsURI
                  : null;
                return (
                  <div
                    key={place.id}
                    className={`p-4 transition-colors ${
                      isSelected ? 'bg-emerald-50/60' : 'hover:bg-slate-50'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedPlaceId(place.id);
                        map?.panTo(place.location);
                        map?.setZoom(15);
                      }}
                      className="w-full text-left cursor-pointer"
                    >
                      <p className="text-sm font-semibold text-slate-900 leading-snug">
                        {place.displayName}
                      </p>
                      {place.formattedAddress && (
                        <p className="text-xs text-slate-500 mt-1 line-clamp-2">
                          {place.formattedAddress}
                        </p>
                      )}
                      <div className="flex items-center gap-2 mt-1.5 text-xs text-slate-500">
                        {place.primaryType && <span>{place.primaryType}</span>}
                        {place.primaryType && place.rating !== null && (
                          <span aria-hidden="true">·</span>
                        )}
                        {place.rating !== null && (
                          <span className="inline-flex items-center gap-1 font-mono tabular-nums text-slate-700">
                            <Star
                              className="w-3 h-3 text-amber-500 fill-amber-500"
                              aria-hidden="true"
                            />
                            {place.rating.toFixed(1)}
                          </span>
                        )}
                      </div>
                    </button>

                    <div className="flex flex-wrap items-center gap-2 mt-3">
                      <button
                        type="button"
                        disabled={savingId === place.id}
                        onClick={() => void handleBookmarkPlace(place)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:text-emerald-900 bg-white border border-slate-200 hover:border-emerald-300 rounded-lg cursor-pointer"
                      >
                        <Bookmark className="w-3 h-3" aria-hidden="true" />
                        <span>
                          {savedPlaces.some((s) => s.googlePlaceId === place.id)
                            ? 'Saved'
                            : savingId === place.id
                              ? 'Saving...'
                              : 'Save'}
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={sharingId === place.id}
                        onClick={() => void handleSharePlace(place)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-emerald-900 bg-white border border-emerald-200 hover:bg-emerald-50 rounded-lg cursor-pointer"
                      >
                        <Send className="w-3 h-3" aria-hidden="true" />
                        <span>{sharingId === place.id ? 'Sharing...' : 'Share in Chat'}</span>
                      </button>

                      {safeMapsUrl && (
                        <a
                          href={safeMapsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 bg-white border border-slate-200 rounded-lg"
                        >
                          <span>Directions</span>
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </a>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>

      {/* Saved Family Places Strip */}
      {savedPlaces.length > 0 && (
        <section
          aria-label="Saved family places"
          className="bg-white border border-slate-200 rounded-xl overflow-hidden"
        >
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Saved Family Places</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Bookmarked neighborhood stores and stops for quick reference.
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {savedPlaces.length} saved
            </span>
          </div>

          <ul className="divide-y divide-slate-100">
            {savedPlaces.map((item) => (
              <li
                key={item.id}
                className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 truncate">{item.name}</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {item.category} · Saved by {item.addedByName}
                  </p>
                </div>
                {item.addedByUid === currentUid && (
                  <button
                    type="button"
                    onClick={() => void handleRemoveBookmark(item.id)}
                    aria-label={`Remove saved place ${item.name}`}
                    className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

export function FamilyMapView(props: FamilyMapViewProps) {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY?.trim() || '';

  if (!apiKey) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-2">
        <MapPin className="w-6 h-6 text-slate-400 mx-auto" aria-hidden="true" />
        <h2 className="font-display text-lg font-bold text-slate-900">Google Maps Not Configured</h2>
        <p className="text-sm text-slate-500 max-w-md mx-auto">
          Connect a Google Maps Platform API key in Settings to browse nearby grocery stores and
          family places on the map.
        </p>
      </div>
    );
  }

  return (
    <APIProvider
      apiKey={apiKey}
      language="en"
      region="IN"
      libraries={['places', 'marker']}
    >
      <FamilyMapWorkspace {...props} />
    </APIProvider>
  );
}
