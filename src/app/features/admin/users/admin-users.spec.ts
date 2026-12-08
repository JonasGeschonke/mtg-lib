import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { type AdminUser, AdminService } from '../../../core/admin/admin.service';
import { AuthService } from '../../../core/auth/auth.service';
import { AdminUsers } from './admin-users';

const ADMIN: AdminUser = {
  id: 'self',
  email: 'ada@example.com',
  displayName: 'Ada Lovelace',
  role: 'administrator',
  disabled: false,
  createdAt: null,
  lastSignInAt: null,
};

const MEMBER: AdminUser = {
  id: 'member',
  email: 'grace@example.com',
  displayName: 'Grace Hopper',
  role: 'member',
  disabled: false,
  createdAt: null,
  lastSignInAt: null,
};

function configure(users: AdminUser[]) {
  const admin = {
    listUsers: vi.fn().mockResolvedValue(users),
    setDisabled: vi.fn().mockResolvedValue(undefined),
  };

  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      { provide: AdminService, useValue: admin },
      { provide: AuthService, useValue: { user: () => ({ id: ADMIN.id }) } },
    ],
  });

  return { admin };
}

async function render(users: AdminUser[]) {
  const { admin } = configure(users);
  const fixture = TestBed.createComponent(AdminUsers);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  return { fixture, admin };
}

describe('AdminUsers', () => {
  it('leads with the display name and keeps the email secondary', async () => {
    const { fixture } = await render([MEMBER]);

    const cells = fixture.nativeElement.querySelectorAll('tbody td') as NodeListOf<HTMLElement>;
    const userCell = cells[0];

    expect(userCell.textContent).toContain('Grace Hopper');
    expect(userCell.textContent).toContain('grace@example.com');
    expect(userCell.querySelector('.font-medium')?.textContent?.trim()).toBe('Grace Hopper');
  });

  it('labels table headers and explains why the current User cannot be disabled', async () => {
    const { fixture } = await render([ADMIN]);

    const headers = fixture.nativeElement.querySelectorAll('th');
    for (const header of headers) {
      expect(header.getAttribute('scope')).toBe('col');
    }

    const disableButton = fixture.nativeElement.querySelector('button[title]');
    expect(disableButton).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('You cannot disable your own account.');
  });

  it('uses the shared empty state for an empty table', async () => {
    const { fixture } = await render([]);

    expect(fixture.nativeElement.querySelector('app-empty-state')).not.toBeNull();
    expect(fixture.nativeElement.textContent).toContain('No Users yet');
  });

  it('confirms before disabling another User', async () => {
    const { fixture, admin } = await render([MEMBER]);

    const disable = [...fixture.nativeElement.querySelectorAll('button')].find((button) =>
      button.textContent?.includes('Disable'),
    ) as HTMLButtonElement | undefined;
    expect(disable).toBeDefined();

    disable?.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(document.body.textContent).toContain('Disable Grace Hopper?');
    expect(admin.setDisabled).not.toHaveBeenCalled();

    const confirm = [...document.body.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Disable User',
    ) as HTMLButtonElement | undefined;
    expect(confirm).toBeDefined();

    confirm?.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(admin.setDisabled).toHaveBeenCalledWith(MEMBER.id, true);
    expect(fixture.nativeElement.textContent).toContain('Disabled');
  });
});
