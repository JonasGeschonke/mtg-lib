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
import { HlmBadgeImports } from '@spartan-ng/helm/badge';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { HlmDialog, HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmSpinnerImports } from '@spartan-ng/helm/spinner';
import { AdminService, type AdminUser } from '../../../core/admin/admin.service';
import { AuthService } from '../../../core/auth/auth.service';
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
    HlmBadgeImports,
    HlmButtonImports,
    HlmCardImports,
    HlmDialogImports,
    HlmInputImports,
    HlmLabelImports,
    HlmSpinnerImports,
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
        [...users, user].sort((left, right) => (left.email ?? '').localeCompare(right.email ?? '')),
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
    if (this.busyUserId() === user.id) return;

    this.busyUserId.set(user.id);

    try {
      await this._admin.setDisabled(user.id, !user.disabled);
      this.users.update((users) =>
        users.map((candidate) =>
          candidate.id === user.id ? { ...candidate, disabled: !user.disabled } : candidate,
        ),
      );
      toast.success(
        user.disabled
          ? `${user.email ?? 'The User'} can sign in again.`
          : `${user.email ?? 'The User'} is disabled.`,
      );
    } catch (error) {
      toast.error(messageOf(error));
    } finally {
      this.busyUserId.set(null);
    }
  }

  readonly minPasswordLength = MIN_PASSWORD_LENGTH;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : 'The account request failed.';
}
