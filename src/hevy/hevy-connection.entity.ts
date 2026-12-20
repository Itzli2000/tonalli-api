import { Column, CreateDateColumn, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

/** A user's Hevy credential, encrypted (ADR-0006). The key itself is never stored in plain text. */
@Entity('hevy_connections')
export class HevyConnection {
  @PrimaryColumn({ name: 'user_id', type: 'uuid' })
  userId!: string;

  @Column({ type: 'text' })
  kind!: 'api_key';

  /** SecretBox output: iv | auth tag | ciphertext. */
  @Column({ name: 'secret_ciphertext', type: 'bytea' })
  secretCiphertext!: Buffer;

  /** Last 4 characters, so the app can say which key is saved without revealing it. */
  @Column({ name: 'secret_last4', type: 'char', length: 4 })
  secretLast4!: string;

  @Column({ name: 'hevy_user_id', type: 'text' })
  hevyUserId!: string;

  @Column({ name: 'hevy_username', type: 'text' })
  hevyUsername!: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
