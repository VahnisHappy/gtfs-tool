import { useEffect, useRef, useState } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import type { RootState } from '../../store';
import { closeStopDetail } from '../../store/slices/appSlice';
import type { Point, Stop } from '../../types';
import { MapActions, RouteActions, StopActions } from '../../store/actions';
import { detailTitle } from '../../services/panelTitle';
import StopOptional from '../molecules/StopOptional';
import CancelSaveButton from '../molecules/CancelSaveButton';
import { errorReason, routesApi, stopsApi } from '../../services/api';
import { reshapeRoutesForMovedStop } from '../../services/routeShape';
import RouteShapeWarning from '../molecules/RouteShapeWarning';
import { ID_LOCKED_HINT, duplicateIdMessage, idInUse } from '../../services/uniqueIds';
import ErrorMessage from '../molecules/ErrorMessage';
import { roundCoord } from '../../factory';
import { FormProvider, useForm } from 'react-hook-form';
import FormInput from '../molecules/FormInput';
import FormNumberInput from '../molecules/FormNumberInput';
import RightPanel from './RightPanel';
import DeleteDialog from './DeleteDialog';
import { useDeleteFlow } from '../../hooks/useDeleteFlow';
import { useMoveOpenStop } from '../../hooks/useMoveOpenStop';
import { coordinateError, nearbyStop, validPosition } from '../../services/stopPlacement';
import { useGuardedPanel } from '../../hooks/unsavedChanges';
import { stopDeleteImpact } from '../../services/deleteImpact';

interface StopFormData {
  stop_id: string,
  stop_name: string,
  /** null until the stop is placed (map click) or typed */
  stop_lat: number | null,
  stop_lon: number | null,
  tts_stop_name?: string,
  stop_code?: string,
  stop_desc?: string,
  zone_id?: string,
  stop_url?: string,
  location_type?: number,
  parent_station?: string,
  stop_timezone?: string
  wheelchair_boarding?: number,
  level_id?: string,
  platform_code?: string,
  stop_access?: number
}

export default function StopContentDetail() {
  const dispatch = useDispatch();
  const isOpen = useSelector((state: RootState) => state.appState.isStopDetailOpen);
  const selectedStop = useSelector((state: RootState) => state.appState.selectedStop);
  const stops = useSelector((state: RootState) => state.stopState.data);
  const routes = useSelector((state: RootState) => state.routeState.data);
  const trips = useSelector((state: RootState) => state.tripState.data);

  const methods = useForm<StopFormData>({
    // Field errors show as soon as a value is invalid (typing or leaving the field), not only on save
    mode: 'all',
    defaultValues: {
      stop_id: '',
      stop_name: '',
      stop_lat: null,
      stop_lon: null,
    }
  });

  const { handleSubmit, reset, watch, setValue, getValues, trigger, setError } = methods;
  const { isDirty } = methods.formState;
  /** Where the opened stop was, to put it back if the panel is discarded after a drag */
  const original = useRef<{ index: number, lat: number, lng: number } | null>(null);

  const watchedName = watch("stop_name");

  const [saveError, setSaveError] = useState<string | null>(null);
  /** Segments of the routes through a moved stop that couldn't be routed (saved as straight lines) */
  const [unrouted, setUnrouted] = useState<{ routeId: string, fromId: string, toId: string }[]>([]);
  const [reshaping, setReshaping] = useState(false);
  /**
   * For a route whose new shape couldn't be saved: where its stored shape still passes the
   * moved stop, so the next save re-routes from there
   */
  const unsavedShapes = useRef(new Map<string, Point>());
  // An error belongs to the stop it was shown for
  const selectedStopKey = selectedStop ? `${selectedStop.mode}:${selectedStop.stopIndex ?? ''}` : null;
  useEffect(() => {
    setSaveError(null);
    setUnrouted([]);
    unsavedShapes.current.clear();
  }, [isOpen, selectedStopKey]);

  // Reset the form only when another stop (or a new one) is opened, not on every change of
  // the selected stop (dragging or placing the marker updates it and must keep typed values)
  const formKey = selectedStop ? `${selectedStop.mode}:${selectedStop.id?.value ?? ''}` : null;
  const lastFormKey = useRef<string | null>(null);
  useEffect(() => {
    if (formKey === lastFormKey.current) return;
    lastFormKey.current = formKey;
    if (selectedStop) {
      if (selectedStop.mode === 'edit') {
        original.current = selectedStop.stopIndex !== undefined
          ? { index: selectedStop.stopIndex, lat: selectedStop.lat, lng: selectedStop.lng }
          : null;
        reset({
          stop_id: selectedStop.id.value,
          stop_name: selectedStop.name.value,
          stop_lat: roundCoord(selectedStop.lat),
          stop_lon: roundCoord(selectedStop.lng),
          stop_code: selectedStop.code?.value,
          stop_desc: selectedStop.description?.value,
          // ... map the rest
        });
      } else if (selectedStop.mode === 'new') {
        reset({
          // Empty: the suggested id is the placeholder, and used if it stays empty
          stop_id: '',
          stop_name: '',
          // Not placed yet: empty, never 0
          stop_lat: typeof selectedStop.lat === 'number' ? roundCoord(selectedStop.lat) : null,
          stop_lon: typeof selectedStop.lng === 'number' ? roundCoord(selectedStop.lng) : null,
        });
      }
    }
  }, [formKey, selectedStop, reset]);

  // Sync lat/lng form fields when coordinates change (from map drag or initial placement)
  useEffect(() => {
    if (
      selectedStop &&
      typeof selectedStop.lat === 'number' &&
      typeof selectedStop.lng === 'number'
    ) {
      // Moving the marker is a change: it makes the form dirty unless it is back where it was
      // (validated: a placed stop clears a "place the stop" error)
      setValue('stop_lat', roundCoord(selectedStop.lat), { shouldDirty: true, shouldValidate: true });
      setValue('stop_lon', roundCoord(selectedStop.lng), { shouldDirty: true, shouldValidate: true });
    }
  }, [selectedStop?.lat, selectedStop?.lng, setValue]);

  /**
   * Re-route the two segments touching stop `stopId` in each route, from where the route's shape
   * passes it now (`from`) to `to`, and save those shapes; the rest of each shape is kept as it
   * was. A segment that couldn't be routed is saved as a straight line and listed in `unrouted`.
   * Returns false if a segment couldn't be routed or a shape couldn't be saved.
   */
  const reshapeRoutes = async (stopId: string, to: Point, jobs: { routeId: string, from: Point }[]) => {
    setReshaping(true);
    try {
      const stopsById = new Map(stops.map(s => [s.id.value, s]));
      const failed: typeof unrouted = [];
      const unsaved: string[] = [];
      for (const { routeId, from } of jobs) {
        const route = routes.find(r => r.id.value === routeId);
        if (!route) continue;
        const [reshaped] = await reshapeRoutesForMovedStop({ routes: [route], stopsById, stopId, from, to });
        if (!reshaped) continue;
        try {
          await routesApi.update(routeId, { route_path: reshaped.path });
          dispatch(RouteActions.setRoutePath({ routeId, path: reshaped.path }));
          unsavedShapes.current.delete(routeId);
          failed.push(...reshaped.failed.map(f => ({ routeId, fromId: f.fromId, toId: f.toId })));
        } catch (error) {
          console.error(error);
          unsavedShapes.current.set(routeId, from);
          unsaved.push(`${routeId} (${errorReason(error)})`);
        }
      }
      setUnrouted(failed);
      if (unsaved.length > 0) {
        setSaveError(`The stop was saved, but the new shape of route ${unsaved.join(', ')} wasn't. Save again to retry.`);
      }
      return failed.length === 0 && unsaved.length === 0;
    } finally {
      setReshaping(false);
    }
  };

  /** Retry the segments that couldn't be routed: their straight lines end at the stop's new position */
  const retryUnrouted = async () => {
    if (!selectedStop || selectedStop.mode !== 'edit') return;
    const to = { lat: roundCoord(selectedStop.lat), lng: roundCoord(selectedStop.lng) };
    const routeIds = [...new Set(unrouted.map(u => u.routeId))];
    setSaveError(null);
    await reshapeRoutes(selectedStop.id.value, to, routeIds.map(routeId => ({ routeId, from: to })));
  };

  /** A new stop's suggested id (the project's pattern), used when its id field is left empty */
  const suggestedId = selectedStop?.mode === 'new' ? selectedStop.id?.value ?? '' : '';

  // Typed coordinates move the marker (a new stop's first valid pair places it); a map click
  // or drag fills the fields (above)
  const moveOpenStop = useMoveOpenStop();
  const moveToTyped = (lat: number | null | undefined, lng: number | null | undefined) => {
    const position = validPosition(lat, lng);
    if (position) moveOpenStop(position);
  };

  // Save needs a position: both fields set and in range
  const watchedLat = watch('stop_lat');
  const watchedLon = watch('stop_lon');
  const position = validPosition(watchedLat, watchedLon);
  /** The other stops' ids (a new stop's own placed marker isn't a clash) */
  const otherStopIds = stops.filter((_, i) => i !== selectedStop?.stopIndex).map(s => s.id.value);
  const typedId = (watch('stop_id') ?? '').trim();
  /** A typed id another stop has: shown under the field, and save is off */
  const idTaken = selectedStop?.mode === 'new' && typedId !== '' && otherStopIds.includes(typedId);

  /** A new stop placed within a few metres of another one: probably a duplicate, but allowed */
  const closeTo = selectedStop?.mode === 'new' && position ? nearbyStop(position, stops, selectedStop.stopIndex) : null;

  const onSubmit = async (data: StopFormData) => {
    setSaveError(null);
    setUnrouted([]);
    // A new stop left without an id gets the suggested one
    const stopId = selectedStop?.mode === 'new' ? (data.stop_id.trim() || suggestedId) : data.stop_id;
    if (!validPosition(data.stop_lat, data.stop_lon)) return;
    try {
      // Clean up the payload: convert string select values to numbers, strip empty optionals
      const cleanData = {
        stop_id: stopId,
        stop_name: data.stop_name,
        stop_lat: roundCoord(Number(data.stop_lat)),
        stop_lon: roundCoord(Number(data.stop_lon)),
        ...(data.tts_stop_name ? { tts_stop_name: data.tts_stop_name } : {}),
        ...(data.stop_code ? { stop_code: data.stop_code } : {}),
        ...(data.stop_desc ? { stop_desc: data.stop_desc } : {}),
        ...(data.zone_id ? { zone_id: data.zone_id } : {}),
        ...(data.stop_url ? { stop_url: data.stop_url } : {}),
        ...(data.location_type != null && data.location_type !== '' as unknown ? { location_type: Number(data.location_type) } : {}),
        ...(data.parent_station ? { parent_station: data.parent_station } : {}),
        ...(data.stop_timezone ? { stop_timezone: data.stop_timezone } : {}),
        ...(data.wheelchair_boarding != null && data.wheelchair_boarding !== '' as unknown ? { wheelchair_boarding: Number(data.wheelchair_boarding) } : {}),
        ...(data.level_id ? { level_id: data.level_id } : {}),
        ...(data.platform_code ? { platform_code: data.platform_code } : {}),
        ...(data.stop_access != null && data.stop_access !== '' as unknown ? { stop_access: Number(data.stop_access) } : {}),
      };

      if (selectedStop?.mode === 'new') {
        // Also on the server (a stop that failed to load): said under the id field
        const placeholderIndex = selectedStop.stopIndex;
        if (await idInUse(stopId, otherStopIds, stopsApi.getById)) {
          setError('stop_id', { type: 'taken', message: duplicateIdMessage('stop', stopId) }, { shouldFocus: true });
          return;
        }
        await stopsApi.create(cleanData);

        const savedStop: Stop = {
          id: { value: stopId, error: undefined },
          name: { value: data.stop_name, error: undefined },
          lat: cleanData.stop_lat,
          lng: cleanData.stop_lon,
          ...(data.stop_code && { code: { value: data.stop_code, error: undefined } }),
          ...(data.stop_desc && { description: { value: data.stop_desc, error: undefined } }),
        };
        // Replace the placeholder placed on the map; without one (coordinates typed in), add the stop
        if (placeholderIndex !== undefined && stops[placeholderIndex]) {
          dispatch(StopActions.updateStop({ index: placeholderIndex, stop: savedStop }));
        } else {
          dispatch(StopActions.addStop(savedStop));
        }
        // Routes that already use the new stop keep it if it was saved under another ID
        dispatch(RouteActions.renameStopInRoutes({ from: selectedStop.id?.value ?? '', to: stopId }));
      } else {
        await stopsApi.update(data.stop_id, cleanData);

        // Update the stop in local state
        const stopIndex = stops.findIndex(s => s.id.value === data.stop_id);
        if (stopIndex !== -1) {
          const updatedStop: Stop = {
            id: { value: data.stop_id, error: undefined },
            name: { value: data.stop_name, error: undefined },
            lat: cleanData.stop_lat,
            lng: cleanData.stop_lon,
            ...(data.stop_code && { code: { value: data.stop_code, error: undefined } }),
            ...(data.stop_desc && { description: { value: data.stop_desc, error: undefined } }),
          };
          dispatch(StopActions.updateStop({ index: stopIndex, stop: updatedStop }));
        }

        // A moved stop moves the routes through it: re-route only the segments touching it
        const to = { lat: cleanData.stop_lat, lng: cleanData.stop_lon };
        const opened = original.current;
        const jobs = routes
          .filter(r => r.stopIds.includes(data.stop_id))
          .flatMap(r => {
            const from = unsavedShapes.current.get(r.id.value) ?? (opened ? { lat: opened.lat, lng: opened.lng } : null);
            return from && (from.lat !== to.lat || from.lng !== to.lng) ? [{ routeId: r.id.value, from }] : [];
          });
        // Saved: discarding no longer puts the stop back, and the form is clean
        if (opened) original.current = { ...opened, ...to };
        reset(data);
        if (jobs.length > 0 && !await reshapeRoutes(data.stop_id, to, jobs)) return;
      }
      dispatch(closeStopDetail());
    } catch (error) {
      console.error(error);
      // The panel stays open with the user's values, so saving can be retried
      setSaveError(`Couldn't save the stop: ${errorReason(error)}. Your changes are still here — try saving again.`);
    }
  };

  /** Close and drop the changes: remove an unsaved new stop, put a dragged stop back */
  const discard = () => {
    if (selectedStop?.mode === 'new' && selectedStop.stopIndex !== undefined) {
      dispatch(StopActions.removeStopByIndex(selectedStop.stopIndex));
      if (selectedStop.id?.value) dispatch(RouteActions.stopDeleted({ stopId: selectedStop.id.value, deletedRouteIds: [] }));
    } else if (selectedStop?.mode === 'edit' && original.current && stops[original.current.index]) {
      dispatch(StopActions.setCoordinates(original.current));
    }
    dispatch(StopActions.selectStop(null));
    dispatch(closeStopDetail());
  };

  const stopId = selectedStop?.id?.value ?? '';
  const requestClose = useGuardedPanel({ isOpen, isDirty, label: `stop ${stopId || '(new)'}`, discard });

  const deletion = useDeleteFlow({
    impact: () => stopDeleteImpact(stopId, routes, trips),
    remove: () => stopsApi.delete(stopId) as Promise<{ deletedRouteIds?: string[] }>,
    onDeleted: result => {
      const index = stops.findIndex(s => s.id.value === stopId);
      if (index >= 0) dispatch(StopActions.removeStopByIndex(index));
      dispatch(StopActions.selectStop(null));
      // Routes left with < 2 stops were deleted with it; the others no longer serve it
      dispatch(RouteActions.stopDeleted({ stopId, deletedRouteIds: result.deletedRouteIds ?? [] }));
      dispatch(closeStopDetail());
    },
  });
  /** Header button: fly to the stop (the map's padding keeps it clear of the panels) */
  // A new stop has no position until it's placed
  const markerAt = typeof selectedStop?.lat === 'number' && typeof selectedStop?.lng === 'number'
    ? { lat: selectedStop.lat, lng: selectedStop.lng }
    : null;
  const hasPosition = markerAt !== null;
  const handleZoomTo = () => {
    if (markerAt) dispatch(MapActions.flyToLocation({ ...markerAt, zoom: 16 }));
  };
  // A new stop has no name yet (only its free id)
  const stopName = selectedStop?.name?.value ?? '';
  const stopLabel = `stop ${stopId}${stopName ? ` (${stopName})` : ''}`;

  return (
    <FormProvider {...methods}>
      <RightPanel
        isOpen={isOpen}
        titleId="stop-panel-title"
        title={detailTitle('stop', selectedStop?.mode, watchedName)}
        zoomTo={hasPosition ? { label: 'zoom to stop', onZoom: handleZoomTo } : undefined}
        onClose={requestClose}
        closeLabel="Close stop panel"
        onSubmit={handleSubmit(onSubmit)}
        footer={<>
          <ErrorMessage message={saveError} className="mx-4" />
          {unrouted.length > 0 && (
            <div className="mx-4">
              <RouteShapeWarning
                segments={unrouted.map(u => `${u.fromId} → ${u.toId} (route ${u.routeId})`)}
                routing={reshaping}
                onRetry={retryUnrouted}
              />
            </div>
          )}

          <CancelSaveButton
            onCancel={requestClose}
            onSave={handleSubmit(onSubmit)}
            // Not until the stop has a valid position
            disabled={reshaping || !position || idTaken}
            // A blocked save shows what's missing (e.g. "place the stop on the map") as field errors
            onBlockedSave={() => { void trigger(); }}
            onDelete={selectedStop?.mode === 'edit' ? deletion.open : undefined}
            deleteLabel={`delete ${stopLabel}`}
          />
        </>}
        overlay={<DeleteDialog itemLabel={stopLabel} state={deletion.state} onConfirm={deletion.confirm} onCancel={deletion.cancel} />}
      >
        <div className="p-4 space-y-4">

          <div className="grid grid-cols-2 gap-3">
            {selectedStop?.mode === 'edit' ? (
              <FormInput name="stop_id" label="stop id" placeholder="stop id" rules={{ required: true }} readOnly hint={ID_LOCKED_HINT} />
            ) : (
              // Empty, with the suggested id as placeholder: left empty, the stop is saved under it
              <FormInput name="stop_id" label="stop id" placeholder={suggestedId || 'stop id'}
                rules={{ validate: (v: string) => !v?.trim() || !otherStopIds.includes(v.trim()) || duplicateIdMessage('stop', v.trim()) }} />
            )}
            <FormInput name="stop_name" label="stop name" placeholder="stop name" rules={{ required: true }} />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <FormNumberInput
              name="stop_lat"
              label="stop lat"
              placeholder="latitude"
              step={0.000001}
              min={-90}
              max={90}
              nullable
              rules={{ validate: v => coordinateError(v, 'lat') ?? (v === null ? 'place the stop on the map' : true) }}
              onValueChange={lat => { void trigger('stop_lat'); moveToTyped(lat, getValues('stop_lon')); }}
            />
            <FormNumberInput
              name="stop_lon"
              label="stop lon"
              placeholder="longitude"
              step={0.000001}
              min={-180}
              max={180}
              nullable
              rules={{ validate: v => coordinateError(v, 'lng') ?? (v === null ? 'place the stop on the map' : true) }}
              onValueChange={lng => { void trigger('stop_lon'); moveToTyped(getValues('stop_lat'), lng); }}
            />
          </div>
          {selectedStop?.mode === 'new' && (
            <div className="-mt-2 space-y-1 text-xs">
              <p className="text-ink-muted">
                {markerAt ? 'click on the map or drag the marker to move the stop' : 'click on the map to place the stop'}
              </p>
              {closeTo && (
                <p role="status" className="text-ink-soft">
                  close to {closeTo.id} ({Math.round(closeTo.meters)} m)
                </p>
              )}
            </div>
          )}

          <StopOptional />
        </div>
      </RightPanel>
    </FormProvider>
  );
}