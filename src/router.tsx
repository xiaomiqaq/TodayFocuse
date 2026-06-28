import { Routes, Route } from 'react-router-dom'
import { TodayPage } from './pages/TodayPage'
import { GoalsListPage } from './pages/GoalsListPage'
import { GoalDetailPage } from './pages/GoalDetailPage'
import { IdeasPage } from './pages/IdeasPage'
import { IdeaEditPage } from './pages/IdeaEditPage'
import { CalendarPage } from './pages/CalendarPage'
import { StatsPage } from './pages/StatsPage'
import { SettingsPage } from './pages/SettingsPage'

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<TodayPage />} />
      <Route path="/goals" element={<GoalsListPage />} />
      <Route path="/goals/:id" element={<GoalDetailPage />} />
      <Route path="/ideas" element={<IdeasPage />} />
      <Route path="/ideas/:id" element={<IdeaEditPage />} />
      <Route path="/calendar" element={<CalendarPage />} />
      <Route path="/stats" element={<StatsPage />} />
      <Route path="/settings" element={<SettingsPage />} />
    </Routes>
  )
}
