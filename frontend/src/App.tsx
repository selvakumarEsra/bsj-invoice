import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import type { ReactNode } from 'react'
import { useAuth } from './auth'
import Login from './pages/Login'
import Registration from './pages/Registration'
import Payment from './pages/Payment'
import Services from './pages/Services'
import BillCopy from './pages/BillCopy'
import Bills from './pages/Bills'
import Patients from './pages/Patients'
import Users from './pages/admin/Users'
import Physios from './pages/admin/Physios'
import ServicesAdmin from './pages/admin/ServicesAdmin'
import Clinic from './pages/admin/Clinic'

function Guard({ children }: { children: ReactNode }) {
  const { me, loading } = useAuth()
  const loc = useLocation()
  if (loading) return null
  if (!me) return <Navigate to="/login" replace state={{ from: loc.pathname }} />
  return <>{children}</>
}

/** Admin settings pages are for the Admin role only (REQ-BSJ-009); the API enforces it too. */
function AdminGuard({ children }: { children: ReactNode }) {
  const { me } = useAuth()
  if (me && me.role !== 'Admin') return <Navigate to="/patients" replace />
  return <Guard>{children}</Guard>
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/visit/new/registration" element={<Guard><Registration /></Guard>} />
      <Route path="/visit/:id/registration" element={<Guard><Registration /></Guard>} />
      <Route path="/visit/:id/payment" element={<Guard><Payment /></Guard>} />
      <Route path="/visit/:id/services" element={<Guard><Services /></Guard>} />
      <Route path="/visit/:id/bill" element={<Guard><BillCopy /></Guard>} />
      <Route path="/bills" element={<Guard><Bills /></Guard>} />
      <Route path="/patients" element={<Guard><Patients /></Guard>} />
      <Route path="/admin/users" element={<AdminGuard><Users /></AdminGuard>} />
      <Route path="/admin/physios" element={<AdminGuard><Physios /></AdminGuard>} />
      <Route path="/admin/services" element={<AdminGuard><ServicesAdmin /></AdminGuard>} />
      <Route path="/admin/clinic" element={<AdminGuard><Clinic /></AdminGuard>} />
      <Route path="*" element={<Navigate to="/visit/new/registration" replace />} />
    </Routes>
  )
}
