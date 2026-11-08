'use client';

import { useEffect, useState } from 'react';
import { AxiosError } from 'axios';
import api from '@/components/utils/axios';

export default function TestConnectionPage() {
    const [status, setStatus] = useState('Connecting...');
    const [crops, setCrops] = useState<any[]>([]);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        async function testBackend() {
            try {
                const response = await api.get('/crops');

                setStatus('Successfully connected to Laravel backend!');
                setCrops(response.data);
            } catch (err) {
                console.error('Connection error:', err);

                const axiosError = err as AxiosError;

                setStatus('Failed to connect to backend');
                setError(
                    axiosError.response
                        ? `HTTP ${axiosError.response.status}: ${axiosError.message}`
                        : axiosError.message
                );
            }
        }

        testBackend();
    }, []);

    return (
        <main style={{ padding: '30px' }}>
            <h1>Laravel & Next.js Connection Test</h1>

            <h2>Status: {status}</h2>

            {error && (
                <p style={{ color: 'red' }}>
                    Error details: {error}
                </p>
            )}

            <h3>Crops fetched from Laravel (/api/crops):</h3>

            {crops.length > 0 ? (
                <pre>{JSON.stringify(crops, null, 2)}</pre>
            ) : (
                <p>No crops returned or the endpoint requires authentication.</p>
            )}
        </main>
    );
}