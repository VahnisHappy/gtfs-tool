import FormInput from './FormInput';
import FormSelectInput from './FormSelectInput';
import OptionalFieldsPanel from './OptionalFieldsPanel';

export default function RouteOptional() {
  return (
    <OptionalFieldsPanel>
      <div className="grid grid-cols-2 gap-3">
        <FormInput name="route_long_name" label="route long name" placeholder="route long name" />
        <FormInput name="route_url" label="route url" placeholder="route url" />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <FormSelectInput
          name="continuous_pickup"
          label="continuous pickup"
          options={[
            { value: "0", label: "Continuous stopping pickup" },
            { value: "1", label: "No continuous stopping pickup" },
            { value: "2", label: "Must phone agency" },
            { value: "3", label: "Must coordinate with driver" }
          ]}
          placeholder="select continuous pickup"
        />
        <FormSelectInput
          name="continuous_drop_off"
          label="continuous drop off"
          options={[
            { value: "0", label: "Continuous stopping drop off" },
            { value: "1", label: "No continuous stopping drop off" },
            { value: "2", label: "Must phone agency" },
            { value: "3", label: "Must coordinate with driver" }
          ]}
          placeholder="select continuous drop off"
        />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <FormInput
          name="network_id"
          label="network id"
          placeholder="network id"
        />
        <FormSelectInput
          name="cemv_support"
          label="cemv support"
          options={[
            { value: "0", label: "No support" },
            { value: "1", label: "Supported" }
          ]}
          placeholder="select cemv support"
        />
      </div>

      <FormInput
        name="route_sort_order"
        label="route sort order"
        placeholder="route sort order"
      />

      <FormInput
        name="route_desc"
        label="route desc"
        placeholder="route desc"
      />
    </OptionalFieldsPanel>
  );
}
