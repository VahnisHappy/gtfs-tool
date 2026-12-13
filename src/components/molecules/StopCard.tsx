import { listRowClass } from "./listRow";

export type StopCardProps = {
    stop: {
        id: { value: string };
        name: { value: string };
    };
    index: number;
    isSelected: boolean;
    onSelect: () => void;
}

export default function StopCard({ stop, isSelected, onSelect }: StopCardProps) {
    const isEmpty = !stop.id.value && !stop.name.value;
    
    return (
        <li
            onClick={onSelect}
            className={listRowClass(isSelected)}
        >
            <div className="flex items-center gap-4">
                <div className="flex-1">
                    <div className="flex items-baseline gap-4">
                        {isEmpty ? (
                            <span className="text-gray-600 italic">
                                New Stop (unsaved)
                            </span>
                        ) : (
                            <>
                                <span className="font-semibold text-gray-900">
                                    {stop.id.value}
                                </span>
                                <span className="text-gray-900">
                                    {stop.name.value}
                                </span>
                            </>
                        )}
                    </div>
                </div>
            </div>
        </li>
    );
};