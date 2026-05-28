import { Component, input } from '@angular/core';

@Component({
  selector: 'app-stat-card',
  template: `
    <div class="stat-card" [style.--accent]="color()">
      <div class="stat-card__header">
        <span class="stat-card__label">{{ label() }}</span>
        <span class="stat-card__badge" [class]="trend() >= 0 ? 'positive' : 'negative'">
          {{ trend() >= 0 ? '+' : '' }}{{ trend() }}%
        </span>
      </div>
      <div class="stat-card__value">{{ prefix() }}{{ formattedValue() }}</div>
      <div class="stat-card__sub">{{ subtitle() }}</div>
      <div class="stat-card__bar">
        <div class="stat-card__bar-fill" [style.width.%]="progress()"></div>
      </div>
    </div>
  `,
  styles: [`
    .stat-card {
      background: var(--color-surface);
      border: 1px solid var(--color-border-light);
      border-radius: var(--radius-lg);
      padding: 1.5rem;
      position: relative;
      overflow: hidden;
      transition: transform 0.25s ease, box-shadow 0.25s ease;
      animation: fadeInUp 0.5s ease backwards;

      &::before {
        content: '';
        position: absolute;
        top: 0;
        left: 0;
        right: 0;
        height: 3px;
        background: var(--accent, var(--color-primary));
        opacity: 0.7;
      }

      &:hover {
        transform: translateY(-2px);
        box-shadow: var(--shadow-hover);
      }

      &__header {
        display: flex;
        justify-content: space-between;
        align-items: center;
        margin-bottom: 0.75rem;
      }

      &__label {
        font-size: 0.82rem;
        font-weight: 500;
        color: var(--color-text-secondary);
        text-transform: uppercase;
        letter-spacing: 0.06em;
      }

      &__badge {
        font-size: 0.72rem;
        font-weight: 600;
        padding: 2px 8px;
        border-radius: 20px;

        &.positive {
          background: rgba(61, 139, 55, 0.1);
          color: var(--color-success);
        }
        &.negative {
          background: rgba(181, 64, 58, 0.1);
          color: var(--color-danger);
        }
      }

      &__value {
        font-family: var(--font-display);
        font-size: 2rem;
        font-weight: 700;
        color: var(--color-text);
        letter-spacing: -0.02em;
        line-height: 1.1;
      }

      &__sub {
        font-size: 0.78rem;
        color: var(--color-text-muted);
        margin-top: 4px;
      }

      &__bar {
        height: 4px;
        background: var(--color-bg);
        border-radius: 2px;
        margin-top: 1rem;
        overflow: hidden;
      }

      &__bar-fill {
        height: 100%;
        background: var(--accent, var(--color-primary));
        border-radius: 2px;
        transition: width 1s cubic-bezier(0.4, 0, 0.2, 1);
      }
    }

    @media (max-width: 768px) {
      .stat-card {
        padding: 1.1rem;

        &__value {
          font-size: 1.5rem;
        }

        &__label {
          font-size: 0.75rem;
        }
      }
    }
  `]
})
export class StatCard {
  label = input('');
  value = input(0);
  prefix = input('');
  subtitle = input('');
  trend = input(0);
  progress = input(0);
  color = input('var(--color-primary)');

  formattedValue() {
    const v = this.value();
    if (v >= 1000) {
      return v.toLocaleString('es-ES');
    }
    return v.toString();
  }
}
