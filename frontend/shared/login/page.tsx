'use client';

import { useState } from 'react';
import { isAxiosError } from 'axios';
import api from '@/components/utils/axios'; 
import { useRouter } from 'next/navigation';

export default function LoginPage() {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);
    const router = useRouter();

    const handleLogin = async (e: React.FormEvent) => {
        e.preventDefault();
        setError(null);
        setLoading(true);

        try {
            // Ask Laravel to set the XSRF-TOKEN cookie before the stateful request.
            await api.get('/sanctum/csrf-cookie');

            await api.post('/api/login', { email, password });

            router.push('/test-connection');
        } catch (err: unknown) {
            console.error('Login error:', err);
            const errorMessage = isAxiosError<{ message?: string; errors?: { email?: string[] } }>(err)
                ? err.response?.data?.errors?.email?.[0] ?? err.response?.data?.message ?? err.message
                : err instanceof Error
                    ? err.message
                    : 'Login failed. Please check your credentials.';
            setError(errorMessage);
        } finally {
            setLoading(false);
        }
    };

    return (
        <main style={{ maxWidth: '400px', margin: '80px auto', padding: '20px', fontFamily: 'sans-serif', border: '1px solid #ddd', borderRadius: '8px' }}>
            <h1>Login</h1>
            
            {error && <div style={{ color: 'red', marginBottom: '15px', background: '#ffe6e6', padding: '10px', borderRadius: '4px' }}>{error}</div>}
            
            <form onSubmit={handleLogin}>
                <div style={{ marginBottom: '15px' }}>
                    <label style={{ display: 'block', marginBottom: '5px' }}>Email</label>
                    <input 
                        type="email" 
                        value={email} 
                        onChange={(e) => setEmail(e.target.value)} 
                        required 
                        style={{ width: '100%', padding: '8px', boxSizing: 'border-box' }}
                    />
                </div>

                <div style={{ marginBottom: '15px' }}>
                    <label style={{ display: 'block', marginBottom: '5px' }}>Password</label>
                    <input 
                        type="password" 
                        value={password} 
                        onChange={(e) => setPassword(e.target.value)} 
                        required 
                        style={{ width: '100%', padding: '8px', boxSizing: 'border-box' }}
                    />
                </div>

                <button 
                    type="submit" 
                    disabled={loading}
                    style={{ width: '100%', padding: '10px', background: '#0070f3', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
                >
                    {loading ? 'Logging in...' : 'Log In'}
                </button>
            </form>
        </main>
    );
}