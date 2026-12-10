import { Directive, effect, inject, input, TemplateRef, ViewContainerRef } from '@angular/core';
import { Permission } from './auth.models';
import { AuthService } from './auth.service';

/**
 * Renders its content only when the user has the permission:
 * `<a *hasPermission="'user:manage'">Usuarios</a>`.
 */
// Reads as a sentence in templates, so it skips the app prefix.
// eslint-disable-next-line @angular-eslint/directive-selector
@Directive({ selector: '[hasPermission]' })
export class HasPermission {
  readonly hasPermission = input.required<Permission>();

  constructor() {
    const template = inject(TemplateRef);
    const container = inject(ViewContainerRef);
    const auth = inject(AuthService);
    let shown = false;

    effect(() => {
      const allowed = auth.has(this.hasPermission());
      if (allowed === shown) {
        return;
      }
      shown = allowed;
      if (allowed) {
        container.createEmbeddedView(template);
      } else {
        container.clear();
      }
    });
  }
}
