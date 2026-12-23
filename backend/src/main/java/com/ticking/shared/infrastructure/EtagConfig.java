package com.ticking.shared.infrastructure;

import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.filter.ShallowEtagHeaderFilter;

/** Gives the public layout of a venue an ETag, so a browser that has it is answered with 304. */
@Configuration
class EtagConfig {

    @Bean
    FilterRegistrationBean<ShallowEtagHeaderFilter> venueEtags() {
        FilterRegistrationBean<ShallowEtagHeaderFilter> registration =
                new FilterRegistrationBean<>(new ShallowEtagHeaderFilter());
        registration.addUrlPatterns("/api/venues/*");
        registration.setName("venueEtags");
        return registration;
    }
}
