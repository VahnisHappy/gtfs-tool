import { listRowClass } from "../../theme/styles";

export type RouteCardProps = {
    route: {
        id: { value: string };
        name: { value: string };
    };
    index: number;
    isSelected: boolean;
    onSelect: () => void;

} 

export default function RouteCard({ route, isSelected, onSelect }: RouteCardProps) {

    return (
        // <div>
        //     <li key={route.id.value}>{route.name.value}</li>
        // </div>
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
                            {route.id.value}
                        </span>
                        <span className="text-ink">
                            {route.name.value}
                        </span>
                    </div>

                </div>
            </div>

        </button>
        </li>
    )
}