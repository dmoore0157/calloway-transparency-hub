/* Official City of Murray Street Department Record of Complaint PDF; source: https://www.murrayky.gov/Blog/16/street-department
 * Base64, split across files so the function can be deployed in pieces under 64 KB. */
import { PART_1 } from './city-form-1.ts';
import { PART_2 } from './city-form-2.ts';
import { PART_3 } from './city-form-3.ts';
import { PART_4 } from './city-form-4.ts';
import { PART_5 } from './city-form-5.ts';
import { PART_6 } from './city-form-6.ts';

export const CITY_COMPLAINT_PDF = PART_1 + PART_2 + PART_3 + PART_4 + PART_5 + PART_6;
