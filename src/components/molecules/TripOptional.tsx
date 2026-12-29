import FormSelectInput from "./FormSelectInput";
import FormInput from "./FormInput";
import OptionalFieldsPanel from "./OptionalFieldsPanel";

export default function TripOptional() {
    return (
        <OptionalFieldsPanel>
            <div className="grid grid-cols-2 gap-3">
                <FormInput name="trip_headsign" label="trip headsign" placeholder="trip headsign" />
                <FormInput name="block_id" label="block id" placeholder="block id" />
            </div>

            {/* No shape id: the app chooses the trip's shape (its route's line, or its imported one) */}
            <FormSelectInput
                name="direction"
                label="direction"
                options={[
                    { value: '0', label: 'outbound' },
                    { value: '1', label: 'inbound' }
                ]}
                placeholder="select direction"
                hint="Stops follow the route's order. For a return trip, make a route with the stops in the other order."
            />

            <div>
                <FormSelectInput
                    name="wheelchair_accessible"
                    label="wheelchair accessible"
                    options={[
                        { value: '0', label: 'No information' },
                        { value: '1', label: 'Accessible' },
                        { value: '2', label: 'Not accessible' }
                    ]}
                    placeholder="select wheelchair access"
                />
            </div>
            <div>
                <FormSelectInput
                    name="bikes_allowed"
                    label="bikes allowed"
                    options={[
                        { value: '0', label: 'No information' },
                        { value: '1', label: 'Allowed' },
                        { value: '2', label: 'Not allowed' }
                    ]}
                    placeholder="select bike access"
                />
            </div>
            <div>
                <FormSelectInput
                    name="cars_allowed"
                    label="cars allowed"
                    options={[
                        { value: '0', label: 'No information' },
                        { value: '1', label: 'Allowed' },
                        { value: '2', label: 'Not allowed' }
                    ]}
                    placeholder="select car access"
                /> 
            </div>
        </OptionalFieldsPanel>
    );
}
