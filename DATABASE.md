# Database Design — AgriSense

Database: MySQL 8. 13 tables. Recommendations are computed on request, not persisted.

## ERD

```mermaid
erDiagram
    organizations ||--o{ users : "has"
    organizations ||--o{ farms : "owns"
    organizations ||--o{ crops : "defines"
    organizations ||--o{ devices : "owns"
    organizations ||--o{ rules : "configures"
    organizations ||--o{ alerts : "receives"
    organizations ||--o{ incidents : "tracks"
    organizations ||--o{ audit_logs : "records"
    users ||--o{ refresh_tokens : "issues"
    users ||--o{ incident_events : "performs"
    farms ||--o{ zones : "contains"
    crops ||--o{ zones : "grows (current)"
    zones ||--o{ devices : "hosts"
    devices ||--o{ telemetry_readings : "emits"
    rules ||--o{ alerts : "produces"
    alerts ||--|| incidents : "opens"
    incidents ||--o{ incident_events : "logs"