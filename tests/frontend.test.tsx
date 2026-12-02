// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { LandingPage } from '../src/components/landing/LandingPage';
import { PaymentComposer } from '../src/components/payments/PaymentComposer';

describe('MeshPay Frontend Components', () => {
  it('renders LandingPage headline, simulation disclaimer, and fires CTA handler', () => {
    const onLaunch = vi.fn();
    render(<LandingPage onLaunchConsole={onLaunch} />);

    expect(
      screen.getByText("Payments that keep moving, even when connectivity doesn't.")
    ).toBeInTheDocument();
    expect(screen.getByText(/Simulation notice:/i)).toBeInTheDocument();

    const cta = screen.getByRole('button', { name: /Open Simulation Console/i });
    fireEvent.click(cta);
    expect(onLaunch).toHaveBeenCalledTimes(1);
  });

  it('validates PaymentComposer prevents identical sender and receiver accounts', () => {
    const accounts = [
      { vpa: 'alice@demo', holderName: 'Alice', balance: 5000, version: 0, createdAt: 1 },
      { vpa: 'bob@demo', holderName: 'Bob', balance: 1000, version: 0, createdAt: 1 },
    ];
    const devices = [
      {
        deviceId: 'phone-alice',
        label: 'Alice Phone',
        hasInternet: false,
        simulatedOffline: false,
        zone: 'Basement',
        x: 100,
        y: 100,
        batteryPct: 80,
        packetCount: 0,
        packetIds: [],
        packets: [],
      },
    ];
    const user = {
      id: 1,
      email: 'op@meshpay.org',
      fullName: 'Operator',
      role: 'OPERATOR' as const,
      vpa: null,
      createdAt: 1,
    };

    render(
      <PaymentComposer
        accounts={accounts}
        devices={devices}
        user={user}
        onAfterAction={async () => {}}
        onNavigate={() => {}}
        onNotify={() => {}}
      />
    );

    const receiverSelect = screen.getByLabelText('Receiver Account');
    fireEvent.change(receiverSelect, { target: { value: 'alice@demo' } });

    const submitBtn = screen.getByRole('button', { name: /Encrypt & Inject Packet/i });
    fireEvent.click(submitBtn);

    expect(screen.getByText('Sender and receiver accounts must be different.')).toBeInTheDocument();
  });
});
