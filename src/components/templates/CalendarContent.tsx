import { useDispatch, useSelector } from "react-redux"
import type { RootState } from "../../store"
import ButtonAction from "../atoms/ButtonAction"
import { openCalendarDetail } from "../../store/slices/appSlice"
import { useMemo, useRef } from "react"
import CalendarCard from "../molecules/CalendarCard"
import ScrollArea from "../molecules/ScrollArea"
import { isSaved, savedDisplayOrder } from "../../services/savedItems"
import { CalendarActions } from "../../store/actions"
import { createCalendar } from "../../factory"
import { useUnsavedChanges } from "../../hooks/unsavedChanges"

export default function CalendarContent() {
    const calendars = useSelector((state: RootState) => state.calendarState.data)
    const dispatch = useDispatch()
    const isCalendarDetailOpen = useSelector((state: RootState) => state.appState.isCalendarDetailOpen)
    const selectedCalendar = useSelector((state: RootState) => state.appState.selectedCalendar)
    // The selected calendar is the one whose panel is open
    const selectedCalendarIndex = isCalendarDetailOpen ? selectedCalendar?.calendarIndex ?? null : null
    const calendarListRef = useRef<HTMLDivElement>(null)
    // Saved calendars only, sorted by id (a new calendar being created shows in its panel, not here)
    const displayOrder = useMemo(() => savedDisplayOrder(calendars, isSaved.calendar), [calendars]);

    const { guard } = useUnsavedChanges()

    const handleNewCalendar = () => guard(() => {
        // Add placeholder calendar to Redux
        const newCalendar = createCalendar();
        dispatch(CalendarActions.addCalendar(newCalendar));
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
                <div className="shrink-0 py-2">
                    <h3 className="text-sm font-semibold text-ink">calendar list ({calendars.length})</h3>
                </div>
                <ScrollArea>
                        {displayOrder.length === 0 ? (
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