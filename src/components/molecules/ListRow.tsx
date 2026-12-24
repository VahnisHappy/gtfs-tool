import { listRowClass } from "../../theme/styles";

export type ListRowProps = {
    /** The item's ID, in bold */
    id: string;
    name: string;
    isSelected: boolean;
    onSelect: () => void;
}

/** One item in a stop or route list: its ID and name; selecting it opens it */
export default function ListRow({ id, name, isSelected, onSelect }: ListRowProps) {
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
                            <span className="font-medium text-ink">{id}</span>
                            <span className="text-ink">{name}</span>
                        </div>
                    </div>
                </div>
            </button>
        </li>
    );
}
