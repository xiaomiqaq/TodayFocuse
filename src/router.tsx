import { Routes, Route } from 'react-router-dom'
import { TodayPage } from './pages/TodayPage'
import { GoalsListPage } from './pages/GoalsListPage'
import { GoalDetailPage } from './pages/GoalDetailPage'
import { CalendarPage } from './pages/CalendarPage'
import { StatsPage } from './pages/StatsPage'

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<TodayPage />} />
      <Route path="/goals" element={<GoalsListPage />} />
      <Route path="/goals/:id" element={<GoalDetailPage />} />
      <Route path="/calendar" element={<CalendarPage />} />
      <Route path="/stats" element={<StatsPage />} />
    </Routes>
  )
}
