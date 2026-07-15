-- ============================================================================
-- LightWatch242 — 0010_power_cycling
-- New issue type: power_cycling — power repeatedly cutting off and coming
-- back on within seconds/minutes ("power going on & off"). Distinct from
-- flickering_power (lights dim/pulse while power stays on) and power_outage
-- (off and staying off); rapid cycling is what damages compressors and
-- electronics, so it deserves its own signal.
--
-- Belongs to the power_loss issue_family, so clustering (0003) already
-- groups it with outage/flicker/low-voltage reports — only the reports
-- check constraint needs to learn the new value. Keep in sync with
-- IssueType in src/lib/types.ts and ISSUE_TYPES in src/lib/constants.ts.
-- ============================================================================

alter table reports
  drop constraint reports_issue_type_chk;

alter table reports
  add constraint reports_issue_type_chk
  check (issue_type in ('power_outage','power_cycling','flickering_power','low_voltage',
                        'broken_streetlight','grid_issue','appliance_damage'));
