import { Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy } from 'passport-local';
import { UsersService } from '../users/users.service';
import type { MeDto } from './dto/me.dto';

/** Checks email and password. Returns the user, or false for any mismatch. */
@Injectable()
export class LocalStrategy extends PassportStrategy(Strategy) {
  constructor(private readonly users: UsersService) {
    super({ usernameField: 'email' });
  }

  async validate(email: string, password: string): Promise<MeDto | false> {
    const user = await this.users.findByEmail(email);
    if (!(await this.users.verifyPassword(user, password))) return false;
    return { id: user!.id, email: user!.email };
  }
}
