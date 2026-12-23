import { listRowClass } from "../../theme/styles";

export type StopCardProps = {
    stop: {
        id: { value: string };
        name: { value: string };
        /** Created in the app, not saved yet */
        isNew?: boolean;
    };
    index: number;
    isSelected: boolean;
    onSelect: () => void;
}

export default function StopCard({ stop, isSelected, onSelect }: StopCardProps) {
    
    return (
        <li>
            <button
                type="button"
                onClick={onSelect}
                aria-pressed={!!isSelected}
                className={listRowClass(isSelected)}
            >
            <div className="flex items-center gap-4">
                <div className="flex-1">
                    <div className="flex items-baseline gap-4">
                        <span className="font-medium text-ink">
                            {stop.id.value}
                        </span>
                        <span className="text-ink">
                            {stop.name.value}
                        </span>
                    </div>
                </div>
            </div>
        </button>
        </li>
    );
};