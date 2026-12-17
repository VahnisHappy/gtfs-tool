import { useDispatch, useSelector } from "react-redux"
import type { RootState } from "../../store"
import ButtonAction from "../atoms/ButtonAction"
import { openCalendarDetail } from "../../store/slices/appSlice"
import { useMemo, useRef } from "react"
import CalendarCard from "../molecules/CalendarCard"
import ListCount from "../molecules/ListCount"
import LoadFailed from "../molecules/LoadFailed"
import ScrollArea from "../molecules/ScrollArea"
import { indexesSortedById } from "../../services/naturalSort";
import { useUnsavedChanges } from "../../hooks/unsavedChanges"

export default function CalendarContent() {
    const calendars = useSelector((state: RootState) => state.calendarState.data)
    /** The calendars couldn't be loaded: an empty list doesn't mean there are none */
    const loadFailed = useSelector((state: RootState) => state.loadState.calendars.error !== null)
    const dispatch = useDispatch()
    const isCalendarDetailOpen = useSelector((state: RootState) => state.appState.isCalendarDetailOpen)
    const selectedCalendar = useSelector((state: RootState) => state.appState.selectedCalendar)
    // The selected calendar is the one whose panel is open
    const selectedCalendarIndex = isCalendarDetailOpen ? selectedCalendar?.calendarIndex ?? null : null
    const calendarListRef = useRef<HTMLDivElement>(null)
    // Sorted by id (the lists hold saved items only: a new one is in its panel until saved)
    const displayOrder = useMemo(() => indexesSortedById(calendars, item => item.id.value), [calendars]);

    const { guard } = useUnsavedChanges()

    const handleNewCalendar = () => guard(() => {
        // Nothing is added to the list until the calendar is saved
        dispatch(openCalendarDetail({ mode: 'new' }))
    })

    /**
     * Row click: select the calendar and open its panel (calendars have no place on the
     * map). A click on the selected calendar deselects it and closes the panel (asking
     * first about unsaved changes).
     */
    const handleOpenCalendar = (index: number) => {
        if (isCalendarDetailOpen && selectedCalendar?.mode === 'edit' && selectedCalendar.calendarIndex === index) {
            guard()
            return
        }
        guard(() => {
            dispatch(openCalendarDetail({ mode: 'edit', ...calendars[index], calendarIndex: index }))
        })
    }

    return (
        <div className="flex min-h-0 w-full flex-1">
            <div
                className="flex-1 flex flex-col min-h-0 transition-all duration-300 ease-in-out"
                ref={calendarListRef}
            >
            <div className="flex-1 flex flex-col min-h-0 transition-all duration-300 ease-in-out">
                    <div className="shrink-0 pb-2 border-b border-glass-rule">
                        <ButtonAction label="new calendar" onClick={handleNewCalendar} fullWidth />
                    </div>
                <LoadFailed kind="calendars" />
                <ListCount count={calendars.length} noun="calendar" />
                <ScrollArea>
                        {displayOrder.length === 0 ? !loadFailed && (
                            <p className="text-ink-muted text-sm px-4 py-4 text-center">no calendars yet. click "new calendar" to create one.</p>
                        ) : (
                            <ul className="space-y-0">
                                {/* Sorted by service ID for display; each card keeps its position in the calendar list */}
                                {displayOrder.map(index => (
                                    <CalendarCard
                                        key={index}
                                        calendar={calendars[index]}
                                        isSelected={selectedCalendarIndex === index}
                                        onSelect={() => handleOpenCalendar(index)}
                                    />
                                ))}
                            </ul>
                        )}
                </ScrollArea>
            </div>
        </div>
        </div>
    )
}