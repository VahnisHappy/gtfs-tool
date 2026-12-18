import './App.css'
import Map from '../../Map'
import { useSelector } from 'react-redux'
import type { RootState } from '../../../store'
import Content from '../Content'
import { useLoadStops } from '../../../services/useLoadStops'
import { useLoadRoutes } from '../../../services/useLoadRoutes'
import { useLoadCalendars } from '../../../services/useLoadCalendars'
import { useLoadTrips } from '../../../services/useLoadTrips'
import useDarkClass from '../../../hooks/useDarkClass'
import { MAP_STYLES } from '../../../data'
import UnsavedChangesProvider from '../../organisms/UnsavedChangesProvider'
import EditorNavigationProvider from '../../organisms/EditorNavigationProvider'
import EmptyProjectStart from '../../organisms/EmptyProjectStart'

export default function App() {
  // Load stops, routes, calendars, and trips from backend on app initialization
  useLoadStops();
  useLoadRoutes();
  useLoadCalendars();
  useLoadTrips();

  // The dark map style switches the editor to its dark theme (the dashboard stays light)
  const mapStyle = useSelector((state: RootState) => state.mapState.mapStyle);
  useDarkClass(mapStyle === MAP_STYLES.find(({ label }) => label === 'dark')?.id);

  // The map fills the screen; the editor panel (Content) and the detail panels float over it.
  // Both sit inside the providers: the map's planner button and the planner use the same
  // unsaved-changes check and navigation as the editor panel.
  return (
    <UnsavedChangesProvider>
      <EditorNavigationProvider>
        <div className="relative h-screen overflow-hidden">
          <div className="absolute inset-0 flex">
            <Map/>
          </div>
          <Content />
          <EmptyProjectStart />
        </div>
      </EditorNavigationProvider>
    </UnsavedChangesProvider>
  )
}
