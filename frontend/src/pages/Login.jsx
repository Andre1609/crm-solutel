import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { useAuth } from '../context/AuthContext';
import imagenSolutel from '../assets/solutel-login.jpg';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();
  const handleSubmit = async (e) => {
    e.preventDefault(); setLoading(true); setError('');
    try { const res = await axios.post('http://localhost:3000/api/auth/login', { email, password }); login(res.data); navigate('/'); }
    catch (err) { setError(err.response?.data?.mensaje || 'Error al iniciar sesión'); }
    finally { setLoading(false); }
  };
  return (
    <div className="min-h-screen bg-brand-50 xl:grid xl:grid-cols-[55fr_45fr]">
      {/* Imagen de la marca: arriba en pantallas chicas, a la izquierda en pantallas grandes */}
      <div className="relative h-44 sm:h-60 xl:h-auto overflow-hidden bg-brand-700">
        <img src={imagenSolutel} alt="Solutel" className="absolute inset-0 h-full w-full object-cover" style={{ objectPosition: 'center 48%' }} />
      </div>

      <div className="flex items-center justify-center px-6 py-10 sm:px-10 xl:min-h-screen">
        <div className="bg-white rounded-2xl shadow-lg p-8 w-full max-w-md border border-brand-100">
          <h2 className="text-2xl font-bold text-brand-700 mb-1">CRM Solutel</h2>
          <p className="text-gray-500 text-sm mb-6">Inicia sesión para continuar</p>
          {error && <div className="bg-red-50 text-red-600 text-sm p-3 rounded-lg mb-4">{error}</div>}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div><label className="block text-sm font-medium text-gray-700 mb-1">Email o nombre de Usuario</label><input type="text" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full border border-gray-300 rounded-lg px-4 py-2 text-sm" placeholder="usuario@solutel.com" required /></div>
            <div><label className="block text-sm font-medium text-gray-700 mb-1">Contraseña</label><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} className="w-full border border-gray-300 rounded-lg px-4 py-2 text-sm" placeholder="••••••••" required /></div>
            <button type="submit" disabled={loading} className="w-full bg-brand-600 hover:bg-brand-700 disabled:opacity-60 text-white font-medium py-2 rounded-lg transition text-sm">{loading ? 'Ingresando...' : 'Ingresar'}</button>
          </form>
        </div>
      </div>
    </div>
  );
}
