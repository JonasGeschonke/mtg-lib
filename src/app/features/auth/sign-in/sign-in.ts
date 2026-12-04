import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideLibrary } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { HlmCheckboxImports } from '@spartan-ng/helm/checkbox';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmLabelImports } from '@spartan-ng/helm/label';
import { HlmSpinnerImports } from '@spartan-ng/helm/spinner';
import { AuthService } from '../../../core/auth/auth.service';
import { safeRedirectPath } from '../../../core/auth/safe-redirect';
import { FieldError } from '../../../shared/ui/field-error/field-error';
import { InlineError } from '../../../shared/ui/inline-error/inline-error';

@Component({
  selector: 'app-sign-in',
  imports: [
    ReactiveFormsModule,
    NgIcon,
    HlmButtonImports,
    HlmCardImports,
    HlmCheckboxImports,
    HlmInputImports,
    HlmLabelImports,
    HlmSpinnerImports,
    FieldError,
    InlineError,
  ],
  providers: [provideIcons({ lucideLibrary })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './sign-in.html',
})
export class SignIn {
  private readonly _auth = inject(AuthService);
  private readonly _router = inject(Router);
  private readonly _route = inject(ActivatedRoute);
  private readonly _formBuilder = inject(NonNullableFormBuilder);

  readonly form = this._formBuilder.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required]],
  });

  readonly showPassword = signal(false);
  readonly submitting = signal(false);
  readonly errorMessage = signal<string | null>(null);

  async submit(): Promise<void> {
    if (this.submitting()) {
      return;
    }

    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.submitting.set(true);
    this.errorMessage.set(null);

    try {
      const { email, password } = this.form.getRawValue();
      await this._auth.signIn(email, password);

      const redirectTo = this._route.snapshot.queryParamMap.get('redirectTo');
      await this._router.navigateByUrl(safeRedirectPath(redirectTo));
    } catch (error) {
      this.errorMessage.set(
        error instanceof Error ? error.message : 'Unable to sign in. Please try again.',
      );
    } finally {
      this.submitting.set(false);
    }
  }
}
