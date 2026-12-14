import { useEffect, useRef, useState } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import type { RootState } from '../../store';
import { closeStopDetail } from '../../store/slices/appSlice';
import type { Stop } from '../../types';
import { RouteActions, StopActions } from '../../store/actions';
import StopOptional from '../molecules/StopOptional';
import CancelSaveButton from '../molecules/CancelSaveButton';
import { errorReason, stopsApi } from '../../services/api';
import { ID_LOCKED_HINT, idInUse } from '../../services/uniqueIds';
import ErrorMessage from '../molecules/ErrorMessage';
import { roundCoord } from '../../factory';
import { FormProvider, useForm } from 'react-hook-form';
import FormInput from '../molecules/FormInput';
import FormNumberInput from '../molecules/FormNumberInput';
import { DETAIL_PANEL_FILL, PANEL_FRAME } from "../atoms/glass";
import DeleteDialog from './DeleteDialog';
import { useDeleteFlow } from '../../hooks/useDeleteFlow';
import { useGuardedPanel } from '../../hooks/unsavedChanges';
import { stopDeleteImpact } from '../../services/deleteImpact';

interface StopFormData {
  stop_id: string,
  stop_name: string,
  stop_lat: number,
  stop_lon: number,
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
    defaultValues: {
      stop_id: '',
      stop_name: '',
      stop_lat: 0,
      stop_lon: 0,
    }
  });

  const { handleSubmit, reset, watch, setValue } = methods;
  const { isDirty } = methods.formState;
  /** Where the opened stop was, to put it back if the panel is discarded after a drag */
  const original = useRef<{ index: number, lat: number, lng: number } | null>(null);

  const watchedName = watch("stop_name");

  const [saveError, setSaveError] = useState<string | null>(null);
  // An error belongs to the stop it was shown for
  const selectedStopKey = selectedStop ? `${selectedStop.mode}:${selectedStop.stopIndex ?? ''}` : null;
  useEffect(() => {
    setSaveError(null);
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
          // The free stop_id generated when the stop was created
          stop_id: selectedStop.id?.value ?? '',
          stop_name: '',
          stop_lat: typeof selectedStop.lat === 'number' ? roundCoord(selectedStop.lat) : 0,
          stop_lon: typeof selectedStop.lng === 'number' ? roundCoord(selectedStop.lng) : 0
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
      setValue('stop_lat', roundCoord(selectedStop.lat), { shouldDirty: true });
      setValue('stop_lon', roundCoord(selectedStop.lng), { shouldDirty: true });
    }
  }, [selectedStop?.lat, selectedStop?.lng, setValue]);

  const onSubmit = async (data: StopFormData) => {
    setSaveError(null);
    try {
      // Clean up the payload: convert string select values to numbers, strip empty optionals
      const cleanData = {
        stop_id: data.stop_id,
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
        // The new stop's own placeholder (placed on the map) is not a clash
        const placeholderIndex = selectedStop.stopIndex;
        const otherIds = stops.filter((_, i) => i !== placeholderIndex).map(s => s.id.value);
        if (await idInUse(data.stop_id, otherIds, stopsApi.getById)) {
          setSaveError(`Stop ID "${data.stop_id}" is already used by another stop. Choose another ID.`);
          return;
        }
        await stopsApi.create(cleanData);

        const savedStop: Stop = {
          id: { value: data.stop_id, error: undefined },
          name: { value: data.stop_name, error: undefined },
          lat: roundCoord(data.stop_lat),
          lng: roundCoord(data.stop_lon),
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
        dispatch(RouteActions.renameStopInRoutes({ from: selectedStop.id?.value ?? '', to: data.stop_id }));
      } else {
        await stopsApi.update(data.stop_id, cleanData);

        // Update the stop in local state
        const stopIndex = stops.findIndex(s => s.id.value === data.stop_id);
        if (stopIndex !== -1) {
          const updatedStop: Stop = {
            id: { value: data.stop_id, error: undefined },
            name: { value: data.stop_name, error: undefined },
            lat: roundCoord(data.stop_lat),
            lng: roundCoord(data.stop_lon),
            ...(data.stop_code && { code: { value: data.stop_code, error: undefined } }),
            ...(data.stop_desc && { description: { value: data.stop_desc, error: undefined } }),
          };
          dispatch(StopActions.updateStop({ index: stopIndex, stop: updatedStop }));
        }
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
  const stopLabel = `stop ${stopId}${selectedStop?.name.value ? ` (${selectedStop.name.value})` : ''}`;

  return (
    <aside
      aria-labelledby="stop-panel-title"
      className={`fixed right-3 top-3 bottom-3 z-50 w-[338px] transition-transform duration-200 ${PANEL_FRAME} ${DETAIL_PANEL_FILL} ${isOpen ? 'translate-x-0' : 'invisible translate-x-[calc(100%+0.75rem)]'}`}
    >

      <FormProvider {...methods}>
        <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col h-full">
          <div className="flex justify-between items-center p-4">
            <h3 id="stop-panel-title" className="text-xl font-semibold">
              {selectedStop?.mode === 'new' ? (watchedName || 'new stop') : (watchedName || 'edit Stop')}
            </h3>
            <button
              onClick={requestClose}
              aria-label="Close stop panel"
              className="rounded text-ink-muted hover:text-ink text-md absolute right-4 top-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-700"
              type="button"
            >
              <svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" width="20" height="20" fill="currentColor" viewBox="0 0 256 256"><path d="M205.66,194.34a8,8,0,0,1-11.32,11.32L128,139.31,61.66,205.66a8,8,0,0,1-11.32-11.32L116.69,128,50.34,61.66A8,8,0,0,1,61.66,50.34L128,116.69l66.34-66.35a8,8,0,0,1,11.32,11.32L139.31,128Z"></path></svg>
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-4 space-y-4 mb-5">

            <div className="grid grid-cols-2 gap-3">
              <FormInput name="stop_id" label="stop id" placeholder="stop id"  rules={{ required: true }}
                readOnly={selectedStop?.mode === 'edit'} hint={selectedStop?.mode === 'edit' ? ID_LOCKED_HINT : undefined} />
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
                rules={{ required: true }}
              />
              <FormNumberInput
                name="stop_lon"
                label="stop lon"
                placeholder="longitude"
                step={0.000001}
                min={-180}
                max={180}
                rules={{ required: true }}
              />
            </div>

            <StopOptional />
          </div>

          <ErrorMessage message={saveError} className="mx-4" />

          <CancelSaveButton
            onCancel={requestClose}
            onSave={handleSubmit(onSubmit)}
            disabled={false}
            onDelete={selectedStop?.mode === 'edit' ? deletion.open : undefined}
            deleteLabel={`delete ${stopLabel}`}
          />
        </form>
      </FormProvider>
      <DeleteDialog itemLabel={stopLabel} state={deletion.state} onConfirm={deletion.confirm} onCancel={deletion.cancel} />
    </aside>
  );
}