/* Customer, DSA and TIP flows: status, assign, book, install. Extra edge and failure cases on top of leadflow.test.ts. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { LEAD_NEXT } from '../src/lib/api/base';
import { fakeApi, loggedIn, reply } from '../test-utils/fakeApi';

const feature = (f: string) => readFileSync(join(__dirname, '..', 'src', 'features', f), 'utf8');

describe('lead status', () => {
  test('marking lost sends the note as the lost reason', async () => {
    const s = await loggedIn('dsa', () => ({}));
    await s.API.updateLeadStatus('5', 'lost', 'No coverage in the area');
    expect(s.calls[0].body).toMatchObject({ status: 'lost', note: 'No coverage in the area', lost_reason: 'No coverage in the area' });
  });

  test('contacted sends no follow-up date and no lost reason', async () => {
    const s = await loggedIn('dsa', () => ({}));
    await s.API.updateLeadStatus('5', 'contacted');
    expect(s.calls[0].body).toEqual({ status: 'contacted' });
  });

  test('a follow-up date goes to the server as a 09:00 local time', async () => {
    const s = await loggedIn('dsa', () => ({}));
    await s.API.updateLeadStatus('5', 'follow_up', '', '2099-03-04');
    expect(new Date((s.calls[0].body as any).followup_at).getHours()).toBe(9);
  });

  test('the server refusing a status change shows its message', async () => {
    const s = await loggedIn('tip', () => reply(400, { message: 'A booked lead cannot go back to contacted' }));
    await expect(s.API.updateLeadStatus('5', 'contacted')).rejects.toThrow('A booked lead cannot go back to contacted');
  });

  test('a booked or installed lead has no next status on the screen', () => {
    expect(LEAD_NEXT.booked).toEqual([]);
    expect(LEAD_NEXT.installed).toEqual([]);
    expect(LEAD_NEXT.new).toEqual(['lost']);
  });
});

describe('assign', () => {
  test('a DSA cannot assign a DSA, and a customer or TIP cannot assign at all', async () => {
    const dsa = await loggedIn('dsa', () => ({}));
    await expect(dsa.API.assignLead('5', '23')).rejects.toThrow('You do not have access to this action.');
    for (const role of ['customer', 'tip']) {
      const s = await loggedIn(role, () => ({}));
      await expect(s.API.assignLead('5', null, '3', { telephone_no: '1', order_no: 'A' })).rejects.toThrow('You do not have access to this action.');
      expect(s.calls).toHaveLength(0);
    }
  });

  test('a DSA assigns the TIP of a booked lead with both numbers', async () => {
    const s = await loggedIn('dsa', () => ({}));
    await s.API.assignLead('5', null, '3', { telephone_no: '7312345', order_no: 'AB-12' });
    expect(s.calls[0].body).toEqual({ tip_user_id: 3, telephone_no: '7312345', order_no: 'AB-12' });
  });

  test('assigning a DSA never sends TIP numbers', async () => {
    const s = await loggedIn('admin', () => ({}));
    await s.API.assignLead('5', '23', null, { telephone_no: '1', order_no: 'A' });
    expect(s.calls[0].body).toEqual({ dsa_user_id: 23 });
  });

  test('the server refusing a TIP before booking shows its message', async () => {
    const s = await loggedIn('admin', () => reply(400, { message: 'A TIP can be assigned only after the lead is booked' }));
    await expect(s.API.assignLead('5', null, '3', { telephone_no: '1', order_no: 'A' })).rejects.toThrow('A TIP can be assigned only after the lead is booked');
  });

  test('the TIP list is for admin and DSA, and keeps the covering TIPs flag', async () => {
    const s = await loggedIn('dsa', () => [{ id: 3, name: 'T', business_name: 'Net', covers_pin: true, is_internal: false }, { id: 1, name: 'Connect Bhai', is_internal: true }]);
    expect(await s.API.tipOptions('5')).toEqual([
      { id: '3', name: 'T', firm: 'Net', covers_pin: true, internal: false },
      { id: '1', name: 'Connect Bhai', firm: '', covers_pin: false, internal: true },
    ]);
    const tip = await loggedIn('tip', () => []);
    await expect(tip.API.tipOptions('5')).rejects.toThrow('You do not have access to this action.');
  });

  test('the Assign TIP dialog checks telephone (digits, max 11) and order number before saving', () => {
    const d = feature('admin/dialogs.tsx');
    expect(d).toContain('/^\\d{1,11}$/');
    expect(d).toContain('Enter the telephone number.');
    expect(d).toContain("tipMode = lead.status === 'booked'");
  });
});

describe('book', () => {
  test('today after 18:00 still books, for the next minute', async () => {
    const s = await loggedIn('dsa', () => ({ id: 1 }));
    const today = new Date();
    today.setMinutes(today.getMinutes() - today.getTimezoneOffset());
    await s.API.createBooking('5', today.toISOString().slice(0, 10));
    const sent = new Date((s.calls[0].body as any).scheduled_at).getTime();
    expect(sent).toBeGreaterThan(Date.now());
  });

  test('a refused booking shows the server message and returns no reference', async () => {
    const s = await loggedIn('dsa', () => reply(400, { message: 'Lead already has an open booking' }));
    await expect(s.API.createBooking('5', '2099-01-02')).rejects.toThrow('Lead already has an open booking');
  });

  test('the booking reference is the id padded to 6 digits', async () => {
    const s = await loggedIn('dsa', () => ({ id: 123 }));
    expect(await s.API.createBooking('5', '2099-01-02')).toBe('BK-000123');
  });
});

describe('install', () => {
  test('cancelling a booking patches the booking', async () => {
    const s = await loggedIn('tip', () => ({}));
    await s.API.updateBookingStatus('9', 'cancelled');
    expect(s.calls[0]).toMatchObject({ method: 'PATCH', path: '/bookings/9', body: { status: 'cancelled' } });
  });

  test('an unknown status change is refused before any call', async () => {
    const s = await loggedIn('tip', () => ({}));
    await expect(s.API.updateBookingStatus('9', 'scheduled')).rejects.toThrow('This status change is not supported.');
    expect(s.calls).toHaveLength(0);
  });

  test('a DSA trying to install gets the server refusal (the server owns this rule)', async () => {
    const s = await loggedIn('dsa', () => reply(403, { message: 'Only the assigned TIP or admin can complete this installation' }));
    await expect(s.API.updateBookingStatus('9', 'installed', 'C-1')).rejects.toThrow('Only the assigned TIP or admin can complete this installation');
  });

  test('a booking with no TIP cannot be started', async () => {
    const s = await loggedIn('admin', () => reply(400, { message: 'Assign a TIP before starting the installation' }));
    await expect(s.API.updateBookingStatus('9', 'in_progress')).rejects.toThrow('Assign a TIP before starting the installation');
  });

  test('the ONT serial is trimmed and upper-cased, and left out when empty', async () => {
    const s = await loggedIn('tip', () => ({}));
    await s.API.updateBookingStatus('9', 'installed', ' C-1 ', '  ');
    await s.API.updateBookingStatus('9', 'installed', 'C-2', ' hwtc12 ');
    expect(s.calls.map((c) => c.body)).toEqual([{ connection_id: 'C-1' }, { connection_id: 'C-2', router_serial: 'HWTC12' }]);
  });
});

describe('who sees which leads', () => {
  test('DSA and TIP read their own list, admin reads with a status filter', async () => {
    const dsa = await loggedIn('dsa', () => ({ total: 0, items: [] }));
    await dsa.API.partnerLeads();
    expect(dsa.calls[0].path).toBe('/leads?page=1&limit=100');
    const admin = await loggedIn('admin', () => ({ total: 0, items: [] }));
    await admin.API.adminLeads({ status: 'new' });
    expect(admin.calls[0].path).toContain('status=new&unassigned=1');
    await expect(dsa.API.myLeads()).rejects.toThrow('You do not have access to this action.');
  });

  test('a customer request with no plan is a callback and with no name still needs one from the screen', async () => {
    const s = fakeApi(() => ({ id: 1, ref_code: 'CB-000001' }));
    await s.API.requestConnection({ name: 'Asha', phone: '9000000042', pincode: '452010' });
    expect(s.calls[0].body).toMatchObject({ source: 'callback', customer_name: 'Asha' });
    expect(s.calls[0].body).not.toHaveProperty('plan_id');
  });

  test('DSA Add lead needs consent and sends the area as a note', async () => {
    const s = await loggedIn('dsa', () => ({ ref_code: 'CB-000007', tip: null }));
    await expect(s.API.dsaAddLead({ consent: false, name: 'A', phone: '9000000042', pincode: '452010' })).rejects.toThrow('Confirm the customer agreed to be contacted.');
    expect(s.calls).toHaveLength(0);
    expect(await s.API.dsaAddLead({ consent: true, name: ' Asha ', phone: '9000000042', pincode: '452010', area: 'Vijay Nagar' })).toEqual({ ref_code: 'CB-000007', tip: null });
    expect(s.calls[0].body).toMatchObject({ customer_name: 'Asha', notes: 'Area: Vijay Nagar' });
  });

  test('a customer, TIP or admin cannot add a lead as a DSA', async () => {
    for (const role of ['customer', 'tip', 'admin']) {
      const s = await loggedIn(role, () => ({}));
      await expect(s.API.dsaAddLead({ consent: true, name: 'A', phone: '9000000042', pincode: '452010' })).rejects.toThrow('You do not have access to this action.');
    }
  });
});

describe('the DSA-first flow in the screens', () => {
  test('TIP screens never offer to assign, and DSA screens never offer to install or pay', () => {
    const tip = ['tip/Leads.tsx', 'tip/Home.tsx', 'tip/TipDashboard.tsx'].map(feature).join('\n');
    expect(tip).not.toMatch(/openAssign|assignLead/);
    const dsa = ['dsa/Leads.tsx', 'dsa/Home.tsx', 'dsa/Lists.tsx', 'dsa/DsaDashboard.tsx'].map(feature).join('\n');
    expect(dsa).not.toMatch(/openInstall|updateBookingStatus|payCharge|carePlanCharge/);
  });

  test('admin assigns a DSA to a new lead and a TIP only to a booked one', () => {
    const d = feature('admin/dialogs.tsx');
    expect(d).toMatch(/tipMode \? 'Choose a TIP/);
    expect(d).toMatch(/lead\.status === 'booked'/);
  });
});
