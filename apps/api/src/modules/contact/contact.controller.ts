import { Body, Controller, Post } from '@nestjs/common';
import { IsEmail, IsIn, IsString, MaxLength, MinLength } from 'class-validator';
import { ContactService } from './contact.service';

const categories = [
  'GENERAL_INQUIRY',
  'TECHNICAL_SUPPORT',
  'INTEGRATION_REQUEST',
  'BUG_REPORT',
  'FEATURE_REQUEST',
  'BILLING_INQUIRY',
  'PARTNERSHIP',
  'OTHER',
] as const;

class CreateContactInquiryDto {
  @IsString() @MinLength(2) @MaxLength(100) name!: string;
  @IsEmail() @MaxLength(254) email!: string;
  @IsString() @MinLength(3) @MaxLength(200) subject!: string;
  @IsIn(categories) category!: (typeof categories)[number];
  @IsString() @MinLength(10) @MaxLength(10_000) message!: string;
}

@Controller('contact')
export class ContactController {
  constructor(private readonly contact: ContactService) {}

  @Post()
  create(@Body() body: CreateContactInquiryDto) {
    return this.contact.create(body);
  }
}
