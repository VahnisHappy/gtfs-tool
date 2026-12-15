import { useId, useState } from 'react';
import { useFormContext } from 'react-hook-form';
import { useSelector } from 'react-redux';
import type { RootState } from '../../store';
import StopTimeItem from './StopTimeItem';
import AutoCalculateSection from './AutoCalculateSection';
import FieldError from '../atoms/FieldError';

interface StopTimeData {
    arrivalTime: string;
    departureTime: string;
    stopHeadsign?: string;
    pickupType?: string;
    dropOffType?: string;
    shapeDistTraveled?: string;
    timepoint?: string;
}

interface CalculatedStopTime {
    stop_sequence: number;
    stop_id: string;
    stop_name: string;
    arrival_time: string;
    departure_time: string;
    shape_dist_traveled: number;
    calculated_distance_meters: number;
    calculated_travel_time_seconds: number;
}

interface StopSequenceItem {
    stopId: string;
    stopName: string;
    stopTime?: StopTimeData;
}

/** The trip's stops with their times; `error` (e.g. missing first/last times) shows in red under it */
export default function TripStopSequence({ error }: { error?: string }) {
    const { watch, setValue } = useFormContext();
    const errorId = `${useId()}-error`;
    const stops = useSelector((state: RootState) => state.stopState?.data || []);
    
    const [calculatedTimesKey, setCalculatedTimesKey] = useState(0);
    
    const stopSequence: StopSequenceItem[] = watch('stopSequence') || [];

    const handleCalculatedTimes = (calculatedTimes: CalculatedStopTime[]) => {
        const updatedSequence = stopSequence.map((stop) => {
            const calculated = calculatedTimes.find(ct => ct.stop_id === stop.stopId);
            if (calculated) {
                return {
                    ...stop,
                    stopTime: {
                        arrivalTime: calculated.arrival_time,
                        departureTime: calculated.departure_time,
                        shapeDistTraveled: String(Math.round(calculated.shape_dist_traveled)),
                    }
                };
            }
            return stop;
        });
        setValue('stopSequence', updatedSequence, { shouldDirty: true });
        setCalculatedTimesKey(prev => prev + 1);
    };

    const handleStopTimeChange = (index: number, arrivalTime: string, departureTime: string) => {
        const updatedSequence = stopSequence.map((stop, i) => {
            if (i === index) {
                return {
                    ...stop,
                    stopTime: {
                        ...stop.stopTime,
                        arrivalTime,
                        departureTime
                    }
                };
            }
            return stop;
        });
        setValue('stopSequence', updatedSequence, { shouldDirty: true });
    };

    return (
        <div className="space-y-2 border-t pt-4">
            <div className="flex justify-between items-center mb-2">
                <h3 className="text-sm font-semibold text-ink">stop sequence ({stopSequence.length})</h3>
                {stopSequence.length >= 2 && (
                <AutoCalculateSection
                    stops={stopSequence.map(s => ({ stopId: s.stopId, stopSequence: 0 }))}
                    onCalculated={handleCalculatedTimes}
                    disabled={stopSequence.length < 2}
                />
            )}
            </div>
            
            {stops.length === 0 ? (
                <div className="p-4 rounded-xs border border-glass-rule">
                    <p className="text-sm text-ink-muted text-center">no stops available</p>
                </div>
            ) : stopSequence.length === 0 ? (
                <div className="p-4 rounded-xs border border-glass-rule">
                    <p className="text-sm text-ink-muted text-center">no stops in sequence. please select route.</p>
                </div>
            ) : (
                <div className="p-2 border border-glass-rule rounded-xs space-y-2">
                    {/* <div className="bg-panel-tint px-3 py-2 flex justify-between items-center">
                        <span className="text-xs font-medium text-ink-muted">search stop ({stopSequence.length} stops)</span>
                    </div> */}
                    <div className="max-h-96 overflow-y-auto">
                        {stopSequence.map((stop, index) => (
                            <StopTimeItem
                                key={`${stop.stopId}-${index}-${calculatedTimesKey}`}
                                stopId={stop.stopId}
                                stopName={stop.stopName}
                                sequence={index + 1}
                                stopTime={stop.stopTime}
                                onTimeChange={(arrival, departure) => handleStopTimeChange(index, arrival, departure)}
                            />
                        ))}
                    </div>
                </div>
                
            )}
            <FieldError id={errorId} section message={error} />
        </div>
    );
}
