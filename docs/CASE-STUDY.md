# AutoFlow: case study

## The idea

A website for garages and their customers. A customer picks a garage, books a slot and follows the job. A garage that gets a walk-in can show a code, so that customer can use it too.

## Where it started

The first version had a wide list of features: fuel logs, expenses, charts, complaints and more. A review found that the main path, booking a service and seeing it through, was buried, and the live API had stopped because its database no longer existed.

## Decisions

- **One job, done well.** The rework keeps booking and the steps around it, and drops the rest.
- **One record per job.** Booking, status, extra work, payment and rating all live on it, so the customer and the garage see the same thing.
- **The server decides.** Each role can reach only its own records, sign-in uses sessions that can be ended, and booking prices come from the garage's own list, not from the browser.
- **Ask before extra work.** The garage sends the price and a photo. The customer approves or declines, and the timeline keeps the answer.
- **The car is the menu.** Tapping the engine, a tyre or a door shows the services for that part.
- **3D where it earns it.** The 3D code loads separately from the rest, and pages such as the garage list do not use it.

## Checks

- API tests cover sign-in, permissions, booking, job steps, payment checks, history and ratings.
- Screens were checked at desktop and phone widths, down to 320px.
- Photo upload was tested through the screens: a 4000×3000 image was stored and shown at 1000×750, 29 KB.
- Lighthouse on a local production build, mobile: the home page and the garage list scored 97 for performance and 100 for accessibility.
- A Razorpay test payment and the password email were run from start to finish.

## Limits

- Devices without a graphics chip see photos of the car instead of 3D, and that version is the one scored above. Speed with 3D on real phones is still to be measured.
- Payments run in Razorpay test mode only.
- The garages and customers shown are sample data.
