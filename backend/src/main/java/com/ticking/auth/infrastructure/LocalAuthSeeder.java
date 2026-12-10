package com.ticking.auth.infrastructure;

import com.ticking.auth.api.LocalSeedIds;
import com.ticking.auth.domain.OrganizationStore;
import com.ticking.auth.domain.Role;
import com.ticking.auth.domain.User;
import com.ticking.auth.domain.UserRepository;
import java.util.EnumSet;
import java.util.Set;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** Creates one user per role for local development. Runs only with the "local" profile. */
@Component
@Profile("local")
class LocalAuthSeeder implements ApplicationRunner {

    private final UserRepository users;
    private final OrganizationStore organizations;
    private final PasswordEncoder passwordEncoder;
    private final String password;

    LocalAuthSeeder(
            UserRepository users,
            OrganizationStore organizations,
            PasswordEncoder passwordEncoder,
            @Value("${ticking.auth.seed-password}") String password) {
        this.users = users;
        this.organizations = organizations;
        this.passwordEncoder = passwordEncoder;
        this.password = password;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        seed("customer@ticking.local", "Carla Cliente", Role.CUSTOMER);
        User staff = seed("staff@ticking.local", "Sergio Puerta", Role.STAFF);
        User producer = seed("producer@ticking.local", "Paula Productora", Role.PRODUCER);
        User otherProducer = seed("producer2@ticking.local", "Pedro Productor", Role.PRODUCER);
        seed("admin@ticking.local", "Ana Admin", Role.ADMIN);

        organizations.createOrganization(LocalSeedIds.NORTH_ORGANIZATION, "Norte Producciones");
        organizations.createOrganization(LocalSeedIds.SOUTH_ORGANIZATION, "Sur Live");
        organizations.addMember(LocalSeedIds.NORTH_ORGANIZATION, producer.getId());
        organizations.addMember(LocalSeedIds.SOUTH_ORGANIZATION, otherProducer.getId());
        organizations.assignStaff(staff.getId(), LocalSeedIds.NORTH_EVENT);
    }

    /** Idempotent: an existing account is left untouched. */
    private User seed(String email, String name, Role role) {
        Set<Role> roles = EnumSet.of(Role.CUSTOMER, role);
        return users.findByEmail(email)
                .orElseGet(() -> users.saveAndFlush(
                        User.withPassword(email, name, passwordEncoder.encode(password), roles)));
    }
}
