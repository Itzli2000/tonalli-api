# Changelog

## [1.2.1] - 2027-01-02

### Documentation

- record the 04:00 start of the morning weigh-in (e9f8b4e)

### Bug Fixes

- **daily**: prefer the first weigh-in from 04:00 over one made after midnight (d0dbfbe)


## [1.2.0] - 2027-01-02

### Documentation

- **m8**: update the note about where fat mass comes from (64a41a8)
- record the merge of the weigh-ins (e994a39)

### Tests

- **exercise**: follow today&#x27;s date in the test over HTTP (7113b12)

### Features

- **daily**: take the first weigh-in of the morning across Health and the scale CSV (61e22a6)
- **renpho**: read weight, body fat and lean mass from the scale CSV (d927ec3)


## [1.1.0] - 2026-12-26

### Features

- **activity**: send the averages of the period in a period by days (cd110eb)
- **activity**: count today in the steps goal only once it is reached (38295ca)
- **reports**: show the real days in 7d, 30d and short dates (6897d3d)
- **rules**: leave the unfinished totals of today out, and the usual range by days (546c319)
- **daily**: keep the row of today in daily_summary (96c9659)

### Bug Fixes

- **reports**: end the monthly cards yesterday in every period (7b855fe)

### Documentation

- record the rule of the periods by days (f332f92)

### Code Refactoring

- **reports**: share the series by days (75386de)


## [1.0.2] - 2026-12-24

### Tests

- use the shared helpers in the e2e specs (1b14c6e)
- add helpers to start the app, delete users and log in (b7181b9)

### Code Refactoring

- **reports**: share invalidPeriod with the report route (f68f77e)
- **stages**: use the shared real day check (0b03a11)

### Bug Fixes

- **reports**: answer 400 for a custom period with an impossible date (eea0081)


## [1.0.1] - 2026-12-23

### CI

- publish the tag and release when a new version reaches main (a181de5)

