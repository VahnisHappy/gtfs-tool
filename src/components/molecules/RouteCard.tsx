import { listRowClass } from "./listRow";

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
    const isEmpty = !route.id.value && !route.name.value;

    return (
        // <div>
        //     <li key={route.id.value}>{route.name.value}</li>
        // </div>
        <li>
            <button
                type="button"
                onClick={onSelect}
                aria-current={isSelected ? 'true' : undefined}
                className={listRowClass(isSelected)}
            >
            <div className="flex items-center gap-4">
                <div className="flex-1">
                    <div className="flex items-baseline gap-4">
                        {isEmpty ? (
                            <span className="text-ink-muted italic">
                                New Route (unsaved)
                            </span>
                        ) : (
                            <>
                            <span className="font-semibold text-ink">
                            {route.id.value}
                            </span>
                            <span className="text-ink">
                                {route.name.value}
                            </span>
                            </>
                        )
                    }
                    </div>

                </div>
            </div>

        </button>
        </li>
    )
}