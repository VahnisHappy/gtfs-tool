import { useEffect, useMemo, useRef, useState } from 'react';
import { FormProvider, useForm, useWatch } from 'react-hook-form';
import { useDispatch, useSelector } from 'react-redux';
import type { RootState } from '../../store';
import Modal from '../atoms/Modal';
import FormInput from '../molecules/FormInput';
import FormSelectInput from '../molecules/FormSelectInput';
import CancelSaveButton from '../molecules/CancelSaveButton';
import type { AgencyFormData, Agency } from '../../types';
import agencySlice from '../../store/slices/agencySlice';
import { AgencyActions } from '../../store/actions';
import { timezoneOptions } from '../../data';
import { agencyApi, ApiError, errorReason } from '../../services/api';
import { PROJECT_ID_TAKEN, suggestProjectId } from '../../services/uniqueIds';
import Notice from '../molecules/Notice';
import { FIELD_TOGGLE } from '../../theme/styles';

export type ProjectModalProps = {
  isOpen: boolean;
  onClose: () => void;
  /** Pass an existing agency to edit. Omit for create mode. */
  agency?: Agency;
  /** After a successful save (the projects page reloads its previews) */
  onSaved?: () => void;
};

/** What the project name, agency name and timezone are for (shown under the fields) */
export const PROJECT_NAME_HINT = 'Only used in this app. Not exported.';
export const AGENCY_NAME_HINT = 'The transit operator, such as HSL.';
export const AGENCY_TIMEZONE_HINT = 'Used for all times in this project.';

/**
 * A project's agency (agency.txt): "new project" or "edit project". The page says project;
 * the fields use their GTFS names. First the project name (optional, only for this app).
 * A new project's agency id follows its agency name ("Chiang Mai Bus" gives "chiang-mai-bus")
 * until the user types an id of their own; an id they already have says so under the field.
 */
export default function ProjectModal({ isOpen, onClose, agency, onSaved }: ProjectModalProps) {
  const dispatch = useDispatch();
  const isEdit = !!agency;

  const hasOptionalData = isEdit && !!(agency.lang?.value || agency.phone?.value || agency.fareUrl?.value || agency.email?.value);
  const [showOptionalFields, setShowOptionalFields] = useState(hasOptionalData);

  /** The user's other projects' ids: a new project can't take one */
  const agencies = useSelector((state: RootState) => state.agencyState.data);
  const takenIds = useMemo(() => (isEdit ? [] : agencies.map(a => a.id.value)), [agencies, isEdit]);
  const [saveError, setSaveError] = useState<string | null>(null);

  const methods = useForm<AgencyFormData>({
    // Checked as the user types, as in the editor's panels (FormInput decides when an error shows)
    mode: 'all',
    defaultValues: {
      project_name: agency?.projectName?.value ?? '',
      agency_id: agency?.id.value ?? '',
      agency_name: agency?.name.value ?? '',
      agency_url: agency?.url.value ?? '',
      agency_timezone: agency?.timezone.value ?? '',
      agency_lang: agency?.lang?.value ?? '',
      agency_phone: agency?.phone?.value ?? '',
      agency_fare_url: agency?.fareUrl?.value ?? '',
      agency_email: agency?.email?.value ?? '',
    },
  });

  const { handleSubmit, reset, control, getValues, setValue, setError } = methods;

  // A new project's id follows the agency name, while it is empty or still the last suggestion
  const agencyName = useWatch({ control, name: 'agency_name' });
  const lastSuggested = useRef('');
  useEffect(() => {
    if (isEdit) return;
    const current = getValues('agency_id');
    if (current !== '' && current !== lastSuggested.current) return;
    const suggested = suggestProjectId(agencyName ?? '', takenIds);
    lastSuggested.current = suggested;
    if (suggested !== current) setValue('agency_id', suggested, { shouldValidate: suggested !== '' });
  }, [agencyName, takenIds, isEdit, getValues, setValue]);

  const toAgency = (data: AgencyFormData): Agency => ({
    ...(data.project_name.trim() && { projectName: { value: data.project_name.trim() } }),
    id: { value: data.agency_id },
    name: { value: data.agency_name },
    url: { value: data.agency_url },
    timezone: { value: data.agency_timezone },
    ...(data.agency_lang && { lang: { value: data.agency_lang } }),
    ...(data.agency_phone && { phone: { value: data.agency_phone } }),
    ...(data.agency_fare_url && { fareUrl: { value: data.agency_fare_url } }),
    ...(data.agency_email && { email: { value: data.agency_email } }),
  });

  const toPayload = (data: AgencyFormData) => ({
    agency_id: data.agency_id,
    agency_name: data.agency_name,
    agency_url: data.agency_url,
    agency_timezone: data.agency_timezone,
    agency_lang: data.agency_lang || undefined,
    agency_phone: data.agency_phone || undefined,
    agency_fare_url: data.agency_fare_url || undefined,
    agency_email: data.agency_email || undefined,
    project_name: data.project_name.trim() || null,
  });

  const onSubmit = async (data: AgencyFormData) => {
    setSaveError(null);
    try {
      if (isEdit) {
        await agencyApi.update(agency.id.value, toPayload(data));
        dispatch(AgencyActions.updateAgency({ id: agency.id.value, data: toAgency(data) }));
      } else {
        await agencyApi.create(toPayload(data));
        dispatch(agencySlice.actions.addAgency(toAgency(data)));
      }
      reset();
      onClose();
      onSaved?.();
    } catch (error) {
      if (!isEdit && error instanceof ApiError && error.status === 409) {
        // Taken since the list was loaded (another tab)
        setError('agency_id', { type: 'taken', message: PROJECT_ID_TAKEN }, { shouldFocus: true });
      } else {
        console.error(`Failed to ${isEdit ? 'update' : 'create'} project:`, error);
        setSaveError(`Couldn't ${isEdit ? 'save' : 'create'} the project: ${errorReason(error)}.`);
      }
    }
  };

  const handleCancel = () => {
    setSaveError(null);
    reset();
    onClose();
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={isEdit ? 'edit project' : 'new project'}>
      <FormProvider {...methods}>
        <form onSubmit={handleSubmit(onSubmit)}>
          <div className="space-y-4">
            {/* Required Fields */}
            <div className="space-y-4">
              <FormInput name="project_name" label="project name" placeholder="e.g., Chiang Mai bus study" hint={PROJECT_NAME_HINT}/>
              <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
                <FormInput name="agency_id" label="agency id" placeholder="e.g., agency-001" disabled={isEdit} errorWhileTyping
                  rules={{ required: true, validate: (v: string) => !takenIds.includes(v.trim()) || PROJECT_ID_TAKEN }}/>
                <FormInput name="agency_name" label="agency name" placeholder="e.g., city transit" rules={{ required: true }} hint={AGENCY_NAME_HINT}/>
              </div>
              <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
                <FormInput name="agency_url" label="agency url" placeholder="https://example.com" rules={{ required: true }}/>
                <FormSelectInput name="agency_timezone" label="agency timezone" options={timezoneOptions} rules={{ required: true }} searchable hint={AGENCY_TIMEZONE_HINT}/>
              </div>
            </div>

            {/* Optional Fields */}
            <div className="relative w-full mt-6 pt-4 border-t border-line">
                <button type="button" className={FIELD_TOGGLE}
                    onClick={() => setShowOptionalFields(!showOptionalFields)}
                >
                    <span>optional fields</span>
                    <svg
                        className={`w-5 h-5 transition-transform ${showOptionalFields ? 'rotate-180' : ''}`}
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                    >
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                    </svg>
                    
                </button>
                {showOptionalFields && (
                    <div className="absolute top-full left-0 w-full mt-2 p-4 space-y-4 border border-line rounded shadow-xl bg-white z-50">
                        <div className="grid grid-cols-2 gap-3">
                            <FormInput name="agency_lang" label="agency lang" placeholder="e.g., en"/>
                            <FormInput name="agency_phone" label="agency phone" placeholder="e.g., +1-555-1234"/>
                        </div>

                        <div>
                            <FormInput name="agency_fare_url" label="agency fare url" placeholder="https://example.com/fares"/>
                            <FormInput name="agency_email" label="agency email" placeholder="e.g., info@example.com"/>
                            <FormInput name="cemv_support" label="cemv support" placeholder="e.g., support@example.com"/>
                        </div>
                    </div>
                )}
            </div>
            
          </div>

            <div className="mt-6">
                <Notice className="mb-3">{saveError}</Notice>
                <CancelSaveButton onCancel={handleCancel} onSave={handleSubmit(onSubmit)}/>
            </div>

        </form>
      </FormProvider>
    </Modal>
  );
}
