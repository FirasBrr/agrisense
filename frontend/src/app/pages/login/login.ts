import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { AuthService } from '../../core/auth.service';

interface DemoRole {
  label: string;
  email: string;
}

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [FormsModule, CommonModule],
  templateUrl: './login.html',
  styleUrl: './login.css',
})
export class Login {
  private auth = inject(AuthService);
  private router = inject(Router);

  readonly roles: DemoRole[] = [
    { label: 'Admin', email: 'admin@alpha.test' },
    { label: 'Farm Manager', email: 'manager@alpha.test' },
    { label: 'Field Operator', email: 'operator@alpha.test' },
  ];

  email = 'admin@alpha.test';
  password = 'Password123!';
  selectedRole = 'admin@alpha.test';
  loading = signal(false);
  error = signal<string | null>(null);

  selectRole(role: DemoRole) {
    this.email = role.email;
    this.password = 'Password123!';
    this.selectedRole = role.email;
    this.error.set(null);
  }

  submit() {
    this.error.set(null);
    this.loading.set(true);

    this.auth.login(this.email.trim(), this.password).subscribe({
      next: () => {
        this.loading.set(false);
        this.router.navigateByUrl('/dashboard');
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(
          err?.error?.message ??
            'The email or password entered does not match an active organization account.',
        );
      },
    });
  }
}