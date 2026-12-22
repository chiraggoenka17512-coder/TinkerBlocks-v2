import type { BoardId } from '../arduino/types';

export type ClassroomRole = 'teacher' | 'student' | 'guest';

export type RegistrationCodeType = 'class' | 'individual' | 'pattern';

export type ActivityKind = 'project_saved' | 'circuit_saved' | 'lab_completed' | 'simulation_run';

export interface StudentProfile {
  uid: string;
  studentLoginId: string;
  displayName: string;
  className: string;
  section: string;
  rollNumber: string;
  registrationCode: string;
  codeType: RegistrationCodeType;
  projectCount: number;
  circuitCount: number;
  simulationRuns: number;
  completedChallengeIds: string[];
  lastActiveAt: number;
  createdAt: number;
  updatedAt: number;
}

export interface TeacherAllowlistEntry {
  emailKey: string;
  email: string;
  displayName: string;
  addedBy: string;
  active: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface RegistrationCode {
  code: string;
  type: 'class' | 'individual';
  className: string;
  section: string;
  active: boolean;
  maxUses: number;
  usedCount: number;
  claimedByUid: string;
  claimedByName: string;
  createdBy: string;
  createdAt: number;
  updatedAt: number;
}

export interface CodePatternConfig {
  enabled: boolean;
  patternRegex: string;
  exampleCode: string;
  hintText: string;
  defaultClass: string;
  defaultSection: string;
  updatedBy: string;
  updatedAt: number;
}

export interface ActivityEvent {
  id: string;
  ownerUid: string;
  kind: ActivityKind;
  title: string;
  detail: string;
  boardId: BoardId;
  createdAt: number;
}

export interface StudentRegistrationInput {
  registrationCode: string;
  displayName: string;
  className: string;
  section: string;
  rollNumber: string;
  pin: string;
}

export const GRADE_OPTIONS = ['A+', 'A', 'B+', 'B', 'C', 'Needs Revision'] as const;

export const LEAD_TEACHER_EMAIL = 'hemantgoenka55@gmail.com';
