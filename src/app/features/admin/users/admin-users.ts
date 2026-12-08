import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideKeyRound,
  lucidePlus,
  lucideShieldCheck,
  lucideUserCheck,
  lucideUserX,
} from '@ng-icons/lucide';
import { toast } from '@spartan-ng/brain/sonner';
import { HlmAlertDialog, HlmAlertDialogImports } from '@spartan-ng/helm/alert-dialog';
import { HlmBadgeImports } from '@spartan-ng/helm/badge';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialog, HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmSpinnerImports } from '@spartan-ng/helm/spinner';
import { AdminService, type AdminUser } from '../../../core/admin/admin.service';
import { AuthService } from '../../../core/auth/auth.service';
import { EmptyState } from '../../../shared/ui/empty-state/empty-state';
import { ErrorState } from '../../../shared/ui/error-state/error-state';
import { FieldError } from '../../../shared/ui/field-error/field-error';
import { InlineError } from '../../../shared/ui/inline-error/inline-error';
import { LoadingState } from '../../../shared/ui/loading-state/loading-state';
import { PageHeader } from '../../../shared/ui/page-header/page-header';

const MIN_PASSWORD_LENGTH = 8;

@Component({
  selector: 'app-admin-users',
  imports: [
    DatePipe,
    ReactiveFormsModule,
    NgIcon,
    HlmAlertDialogImports,
    HlmBadgeImports,
    HlmButtonImports,
    HlmDialogImports,
    HlmInputImports,
    HlmLabelImports,
    HlmSpinnerImports,
    EmptyState,
    ErrorState,
    FieldError,
    InlineError,
    LoadingState,
    PageHeader,
  ],
  providers: [
    provideIcons({
      lucideKeyRound,
      lucidePlus,
      lucideShieldCheck,
      lucideUserCheck,
      lucideUserX,
    }),
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './admin-users.html',
})
export class AdminUsers {
  private readonly _admin = inject(AdminService);
  private readonly _auth = inject(AuthService);
  private readonly _formBuilder = inject(NonNullableFormBuilder);

  readonly users = signal<AdminUser[]>([]);
  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly busyUserId = signal<string | null>(null);
  readonly submitting = signal(false);
  readonly formError = signal<string | null>(null);
  readonly resetTarget = signal<AdminUser | null>(null);
  readonly disableTarget = signal<AdminUser | null>(null);

  readonly currentUserId = computed(() => this._auth.user()?.id ?? null);

  readonly createForm = this._formBuilder.group({
    email: ['', [Validators.required, Validators.email]],
    displayName: [''],
    password: ['', [Validators.required, Validators.minLength(MIN_PASSWORD_LENGTH)]],
  });

  readonly resetForm = this._formBuilder.group({
    password: ['', [Validators.required, Validators.minLength(MIN_PASSWORD_LENGTH)]],
  });

  private readonly _createDialog = viewChild.required<HlmDialog>('createDialog');
  private readonly _resetDialog = viewChild.required<HlmDialog>('resetDialog');
  private readonly _disableDialog = viewChild.required<HlmAlertDialog>('disableDialog');

  constructor() {
    void this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.errorMessage.set(null);

    try {
      this.users.set(await this._admin.listUsers());
    } catch (error) {
      this.errorMessage.set(messageOf(error));
    } finally {
      this.loading.set(false);
    }
  }

  openCreate(): void {
    this.formError.set(null);
    this.createForm.reset();
    this._createDialog().open();
  }

  async create(): Promise<void> {
    if (this.submitting()) return;
    if (this.createForm.invalid) {
      this.createForm.markAllAsTouched();
      return;
    }

    this.submitting.set(true);
    this.formError.set(null);

    try {
      const { email, password, displayName } = this.createForm.getRawValue();
      const user = await this._admin.createUser({
        email,
        password,
        displayName: displayName.trim() || undefined,
      });
      this.users.update((users) =>
        [...users, user].sort((left, right) =>
          (left.displayName || left.email || '').localeCompare(
            right.displayName || right.email || '',
          ),
        ),
      );
      this._createDialog().close();
      toast.success(`Account created for ${user.email ?? email}.`);
    } catch (error) {
      this.formError.set(messageOf(error));
    } finally {
      this.submitting.set(false);
    }
  }

  openReset(user: AdminUser): void {
    this.resetTarget.set(user);
    this.formError.set(null);
    this.resetForm.reset();
    this._resetDialog().open();
  }

  async resetPassword(): Promise<void> {
    if (this.submitting()) return;
    if (this.resetForm.invalid) {
      this.resetForm.markAllAsTouched();
      return;
    }

    const target = this.resetTarget();
    if (target === null) return;

    this.submitting.set(true);
    this.formError.set(null);

    try {
      await this._admin.resetPassword(target.id, this.resetForm.getRawValue().password);
      this._resetDialog().close();
      toast.success(`Password reset for ${target.email ?? 'the User'}.`);
    } catch (error) {
      this.formError.set(messageOf(error));
    } finally {
      this.submitting.set(false);
    }
  }

  async toggleDisabled(user: AdminUser): Promise<void> {
    await this.setDisabled(user, !user.disabled);
  }

  openDisable(user: AdminUser): void {
    if (user.id === this.currentUserId()) return;
    this.disableTarget.set(user);
    this._disableDialog().open();
  }

  async confirmDisable(): Promise<void> {
    const target = this.disableTarget();
    if (target === null) return;

    const disabled = await this.setDisabled(target, true);
    if (disabled) {
      this._disableDialog().close();
    }
  }

  private async setDisabled(user: AdminUser, disabled: boolean): Promise<boolean> {
    if (this.busyUserId() === user.id) return false;

    this.busyUserId.set(user.id);

    try {
      await this._admin.setDisabled(user.id, disabled);
      this.users.update((users) =>
        users.map((candidate) =>
          candidate.id === user.id ? { ...candidate, disabled } : candidate,
        ),
      );
      toast.success(
        disabled
          ? `${this.userLabel(user)} is disabled.`
          : `${this.userLabel(user)} can sign in again.`,
      );
      return true;
    } catch (error) {
      toast.error(messageOf(error));
      return false;
    } finally {
      this.busyUserId.set(null);
    }
  }

  userLabel(user: AdminUser): string {
    return user.displayName || user.email || 'This User';
  }

  readonly minPasswordLength = MIN_PASSWORD_LENGTH;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : 'The account request failed.';
}
