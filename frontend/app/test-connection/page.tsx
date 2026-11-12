'use client';

import { useEffect, useState } from 'react';
import { isAxiosError } from 'axios';
import api from '@/components/utils/axios';

interface Crop {
    id: number;
    name: string;
}

export default function TestConnectionPage() {
    const [status, setStatus] = useState<string>('Connecting...');
    const [crops, setCrops] = useState<Crop[]>([]);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        async function testBackend() {
            try {
                await api.get('/sanctum/csrf-cookie');

                const response = await api.get<Crop[]>('/api/crops');
                
                setStatus('Successfully connected to Laravel backend! 🎉');
                setCrops(response.data);
            } catch (err: unknown) {
                console.error('Connection error:', err);
                setStatus('Failed to connect to backend ❌');
                
                const errorMessage = isAxiosError<{ message?: string }>(err)
                    ? err.response?.data?.message ?? err.message
                    : err instanceof Error
                        ? err.message
                        : 'Unknown error occurred';
                setError(errorMessage);
            }
        }

        testBackend();
    }, []);

    return (
        <main style={{ padding: '40px', fontFamily: 'sans-serif' }}>
            <h1>Laravel & Next.js Connection Test</h1>
            
            <div style={{ marginTop: '20px', padding: '15px', background: '#f4f4f4', borderRadius: '5px' }}>
                <h3>Status: {status}</h3>
                {error && <p style={{ color: 'red' }}>Error details: {error}</p>}
            </div>

            <div style={{ marginTop: '20px' }}>
                <h3>Crops fetched from Laravel (`/api/crops`):</h3>
                {crops.length > 0 ? (
                    <ul>
                        {crops.map((crop) => (
                            <li key={crop.id}>{crop.name}</li>
                        ))}
                    </ul>
                ) : (
                    <p>No crops found or route requires authentication.</p>
                )}
            </div>
        </main>
    );
}