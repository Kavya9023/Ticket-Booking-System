import { Routes, Route, Navigate } from 'react-router-dom';
import Navbar from './components/Navbar';
import Login from './pages/Login';
import Register from './pages/Register';
import EventsList from './pages/EventsList';
import EventDetail from './pages/EventDetail';
import MyBookings from './pages/MyBookings';
import MyWaitlist from './pages/MyWaitlist';
import WaitlistComplete from './pages/WaitlistComplete';
import OrganiserDashboard from './pages/OrganiserDashboard';
import AdminVenues from './pages/AdminVenues';
import { useAuth } from './context/AuthContext';

function RequireAuth({ roles, children }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to="/events" replace />;
  return children;
}

export default function App() {
  return (
    <>
      <Navbar />
      <Routes>
        <Route path="/" element={<Navigate to="/events" replace />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/events" element={<EventsList />} />
        <Route path="/events/:id" element={<EventDetail />} />
        <Route path="/waitlist/:id/complete" element={<RequireAuth roles={['customer']}><WaitlistComplete /></RequireAuth>} />
        <Route path="/my-bookings" element={<RequireAuth roles={['customer']}><MyBookings /></RequireAuth>} />
        <Route path="/my-waitlist" element={<RequireAuth roles={['customer']}><MyWaitlist /></RequireAuth>} />
        <Route path="/organiser" element={<RequireAuth roles={['organiser', 'admin']}><OrganiserDashboard /></RequireAuth>} />
        <Route path="/admin/venues" element={<RequireAuth roles={['admin']}><AdminVenues /></RequireAuth>} />
      </Routes>
    </>
  );
}
