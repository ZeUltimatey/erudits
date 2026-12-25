# Use an official PHP image with Apache
FROM php:8.2-apache

# Install system dependencies
RUN apt-get update && apt-get install -y \
    git zip unzip curl libpng-dev libonig-dev libxml2-dev \
    && docker-php-ext-install pdo_mysql mbstring exif pcntl bcmath gd

# Install Composer
COPY --from=composer:2.7 /usr/bin/composer /usr/bin/composer

# Set working directory
WORKDIR /var/www/html

# Copy app files
COPY . /var/www/html

# Install Composer dependencies
RUN composer install --no-dev --optimize-autoloader

# Link storage with public storage
RUN php artisan storage:link

# Set file permissions
RUN chown -R www-data:www-data /var/www/html \
    && chmod -R 755 /var/www/html/storage /var/www/html/bootstrap/cache

# Update Apache DocumentRoot to the Laravel public directory
RUN sed -i 's|DocumentRoot /var/www/html|DocumentRoot /var/www/html/public|' /etc/apache2/sites-available/000-default.conf

# Enable Apache mod_rewrite and mod_headers
RUN a2enmod rewrite headers

# Security headers, and hide the Apache/PHP versions
COPY docker/security-headers.conf /etc/apache2/conf-available/security-headers.conf
RUN a2enconf security-headers \
    && echo "expose_php = Off" > /usr/local/etc/php/conf.d/zz-security.ini

# Expose port 80
EXPOSE 80

# Start Apache
CMD ["apache2-foreground"]
