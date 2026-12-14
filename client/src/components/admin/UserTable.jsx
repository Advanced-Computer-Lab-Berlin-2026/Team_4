import StatusBadge from '../common/StatusBadge';
import './user-table.css';

export default function UserTable({ users, onToggleStatus, onDelete, onViewDetails, busy = false, currentUserId }) {
  return (
    <div className="card table-wrap" role="region" aria-label="Registered users" tabIndex={0}>
      <table className="admin-user-table" aria-label="Users">
        <thead>
          <tr>
            <th scope="col">Name</th>
            <th scope="col">Username</th>
            <th scope="col">Email</th>
            <th scope="col">Role</th>
            <th scope="col">Verification status</th>
            <th scope="col">Account status</th>
            <th scope="col">Actions</th>
          </tr>
        </thead>
        <tbody>
          {users.length === 0 && <tr><td colSpan={7}>No users found.</td></tr>}
          {users.map((user) => (
            <tr key={user._id}>
              <td className="admin-user-name"><strong>{user.name}</strong></td>
              <td className="admin-user-username">{user.username}</td>
              <td className="admin-user-email">{user.email}</td>
              <td className="admin-user-role">{user.role}</td>
              <td className="admin-user-status"><StatusBadge status={user.lenderStatus || 'Standard'} /></td>
              <td className="admin-user-status"><StatusBadge status={user.status || 'active'} /></td>
              <td>
                <div className="admin-user-actions">
                  <button type="button" className="btn btn-small btn-secondary" disabled={busy} onClick={() => onViewDetails(user)}>View</button>
                  <button type="button" className="btn btn-small btn-secondary" disabled={busy || user.role === 'admin'}
                    onClick={() => onToggleStatus(user._id, user.status)}>
                    {user.status === 'suspended' ? 'Reinstate' : 'Suspend'}
                  </button>
                  <button type="button" className="btn btn-small btn-danger" disabled={busy || user._id === currentUserId}
                    onClick={() => onDelete(user._id)}>Remove</button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
