import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { hash, verify } from 'argon2';
import { Repository } from 'typeorm';
import { User } from './user.entity';

export const MIN_PASSWORD_LENGTH = 12;

// A real argon2id hash of a random string. Verifying against it makes an unknown
// email cost the same time as a wrong password, so timing does not reveal which
// emails exist.
const DUMMY_HASH =
  '$argon2id$v=19$m=65536,t=3,p=4$mQNtS5FWVKu+IKxLzD5ELA$S3yhUz97c2ZKRMQPPDySGzdnk5RxQoN/SUxruTttENI';

@Injectable()
export class UsersService {
  constructor(@InjectRepository(User) private readonly users: Repository<User>) {}

  async create(email: string, password: string): Promise<User> {
    if (password.length < MIN_PASSWORD_LENGTH) {
      throw new Error(`Password must be at least ${MIN_PASSWORD_LENGTH} characters`);
    }
    const user = this.users.create({ email, passwordHash: await hash(password) });
    return this.users.save(user);
  }

  findById(id: string): Promise<User | null> {
    return this.users.findOneBy({ id });
  }

  findByEmail(email: string): Promise<User | null> {
    return this.users.findOneBy({ email });
  }

  async verifyPassword(user: User | null, password: string): Promise<boolean> {
    if (!user) {
      await verify(DUMMY_HASH, password).catch(() => false);
      return false;
    }
    return verify(user.passwordHash, password);
  }
}
