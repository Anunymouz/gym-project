import { describe, expect, it } from 'vitest';
import { parseCoordinates } from './gym-applications.js';
import { openingStatus } from './gyms.js';
import { cedisToPesewas, formatGhs, pesewas } from './money.js';
import { reviewerName, reviewSchema, toRating } from './reviews.js';
import { emailSchema, ghanaPhoneSchema, nearbyGymsQuerySchema, otpCodeSchema, updateProfileSchema } from './schemas.js';

describe('money', () => {
  it('converts cedis to integer pesewas', () => {
    expect(cedisToPesewas(350)).toBe(35000);
    expect(cedisToPesewas(12.5)).toBe(1250);
  });
  it('rejects fractional or negative pesewas', () => {
    expect(() => pesewas(1.5)).toThrow(RangeError);
    expect(() => pesewas(-1)).toThrow(RangeError);
  });
  it('formats with the cedi sign', () => {
    expect(formatGhs(pesewas(35000))).toMatch(/^GH₵\s?350$/);
    expect(formatGhs(pesewas(3960))).toMatch(/^GH₵\s?39\.60$/);
    expect(formatGhs(pesewas(875))).toMatch(/^GH₵\s?8\.75$/);
  });
});

describe('schemas', () => {
  it('normalises email', () => {
    expect(emailSchema.parse('  Ama@Example.COM ')).toBe('ama@example.com');
    expect(emailSchema.safeParse('not-an-email').success).toBe(false);
  });
  it('accepts only 6-digit codes', () => {
    expect(otpCodeSchema.safeParse('123456').success).toBe(true);
    expect(otpCodeSchema.safeParse('12345a').success).toBe(false);
  });
  it('normalises Ghana phone numbers to E.164', () => {
    expect(ghanaPhoneSchema.parse('024 123 4567')).toBe('+233241234567');
    expect(ghanaPhoneSchema.safeParse('+1 555 123 4567').success).toBe(false);
  });
  it('validates nearby gym queries', () => {
    expect(nearbyGymsQuerySchema.safeParse({ lat: '5.63', lng: '-0.16', radiusKm: '5' }).success).toBe(true);
    expect(nearbyGymsQuerySchema.safeParse({ lat: 5.63, lng: -0.16, radiusKm: 7 }).success).toBe(false);
  });
  it('validates the profile step', () => {
    expect(updateProfileSchema.parse({ firstName: '  Ama ', lastName: 'Owusu', goal: 'build_strength', phone: '024 123 4567' })).toEqual({
      firstName: 'Ama',
      lastName: 'Owusu',
      goal: 'build_strength',
      phone: '+233241234567',
    });
    expect(updateProfileSchema.parse({ firstName: 'Kwame', lastName: "O'Neil-Mensah", phone: '' }).phone).toBeNull();
    expect(updateProfileSchema.parse({ firstName: 'Nana  Akua', lastName: 'Boateng' }).firstName).toBe('Nana Akua');
    expect(updateProfileSchema.safeParse({ firstName: 'Ama', lastName: '' }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ firstName: '<script>', lastName: 'X' }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ firstName: 'Ama', lastName: 'Owusu', goal: 'fly' }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ name: 'Ama Owusu' }).success).toBe(false);
  });
});

describe('openingStatus', () => {
  const hours = { mon: [{ open: '05:00', close: '22:00' }], sun: [] };
  it('reports open and closing time', () => {
    expect(openingStatus(hours, new Date('2026-11-16T10:30:00Z'))).toEqual({ isOpen: true, label: 'Open until 10pm' });
  });
  it('reports the next opening time and closed days', () => {
    expect(openingStatus(hours, new Date('2026-11-16T04:00:00Z'))).toEqual({ isOpen: false, label: 'Opens at 5am' });
    expect(openingStatus(hours, new Date('2026-11-15T10:00:00Z'))).toEqual({ isOpen: false, label: 'Closed now' });
  });
});


describe('parseCoordinates', () => {
  it('reads plain coordinates and Google Maps links', () => {
    expect(parseCoordinates('5.6357, -0.1573')).toEqual({ lat: 5.6357, lng: -0.1573 });
    expect(parseCoordinates('https://www.google.com/maps/place/X/@5.6357114,-0.1573021,17z/data=x')).toEqual({ lat: 5.6357114, lng: -0.1573021 });
    expect(parseCoordinates('https://maps.google.com/?q=5.60521,-0.17181')).toEqual({ lat: 5.60521, lng: -0.17181 });
    expect(parseCoordinates('East Legon')).toBeNull();
  });
});

describe('fees', () => {
  it('converts percentages and charges exactly what checkout charges', async () => {
    const { feeFor, formatPercent, percentToBps, feeBpsSchema } = await import('./fees.js');
    expect(percentToBps(2.5)).toBe(250);
    expect(formatPercent(250)).toBe('2.5%');
    expect(formatPercent(200)).toBe('2%');
    expect(feeFor(35000, 250)).toBe(875); // GH₵350 × 2.5% = GH₵8.75
    expect(feeFor(4000, 333)).toBe(133); // rounds to the nearest pesewa
    expect(feeBpsSchema.safeParse(3001).success).toBe(false);
    expect(feeBpsSchema.safeParse(-1).success).toBe(false);
    expect(feeBpsSchema.safeParse(2.5).success).toBe(false);
  });
});

describe('reviews', () => {
  it('averages to one decimal, and has no rating before the first review', () => {
    expect(toRating(0, 0)).toBeNull();
    expect(toRating(3, 14)).toEqual({ average: 4.7, count: 3 });
  });
  it('shows only a first name and last initial', () => {
    expect(reviewerName('Ama', 'Owusu', 'Ama Owusu')).toBe('Ama O.');
    expect(reviewerName(null, null, 'Kwame Nkrumah-Addo')).toBe('Kwame N.');
    expect(reviewerName('Kofi', null, 'Kofi')).toBe('Kofi');
    expect(reviewerName(null, null, null)).toBe('BGYM member');
  });
  it('accepts stars alone, and only whole stars from 1 to 5', () => {
    expect(reviewSchema.safeParse({ rating: 5 }).success).toBe(true);
    for (const rating of [0, 6, 4.5, '5']) expect(reviewSchema.safeParse({ rating }).success).toBe(false);
  });
});
