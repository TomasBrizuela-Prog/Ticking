import { TestBed } from '@angular/core/testing';
import { formatPrice } from './format-price';
import { Price } from './price';

describe('Price', () => {
  it('formats cents as Argentine pesos', () => {
    expect(formatPrice(9_240_000)).toBe('$92.400');
    expect(formatPrice(980_000)).toBe('$9.800');
    expect(formatPrice(124_000_000)).toBe('$1.240.000');
    expect(formatPrice(0)).toBe('$0');
  });

  it('shows the optional label above the amount', async () => {
    const fixture = TestBed.createComponent(Price);
    fixture.componentRef.setInput('amount', 2_650_000);
    fixture.componentRef.setInput('fromLabel', 'Desde');
    await fixture.whenStable();

    const text = (fixture.nativeElement as HTMLElement).textContent;
    expect(text).toContain('Desde');
    expect(text).toContain('$26.500');
  });
});
