import { TestBed } from '@angular/core/testing';
import { SIDEBAR_STORAGE_KEY, SidebarService } from './sidebar.service';

function sidebarService(): SidebarService {
  return TestBed.inject(SidebarService);
}

describe('SidebarService', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
    localStorage.clear();
  });

  it('starts expanded when no choice is stored', () => {
    expect(sidebarService().collapsed()).toBe(false);
  });

  it('restores a stored collapsed choice', () => {
    localStorage.setItem(SIDEBAR_STORAGE_KEY, 'collapsed');

    expect(sidebarService().collapsed()).toBe(true);
  });

  it('ignores an unrecognised stored value', () => {
    localStorage.setItem(SIDEBAR_STORAGE_KEY, 'hidden');

    expect(sidebarService().collapsed()).toBe(false);
  });

  it('toggles and persists the choice', () => {
    const sidebar = sidebarService();

    sidebar.toggle();
    expect(sidebar.collapsed()).toBe(true);
    expect(localStorage.getItem(SIDEBAR_STORAGE_KEY)).toBe('collapsed');

    sidebar.toggle();
    expect(sidebar.collapsed()).toBe(false);
    expect(localStorage.getItem(SIDEBAR_STORAGE_KEY)).toBe('expanded');
  });

  it('keeps the choice when storage is unavailable', () => {
    const sidebar = sidebarService();
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('Storage is blocked');
    });

    sidebar.setCollapsed(true);

    expect(sidebar.collapsed()).toBe(true);
    setItem.mockRestore();
  });
});
